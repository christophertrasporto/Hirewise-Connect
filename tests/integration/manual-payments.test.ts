import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";
import { testDb, resetDb } from "../setup/db";
import { approveManualPayment, createManualQrUploadUrl, listManualPayments, manualPaymentForLearner, manualQrImageUrl, manualQrSettings, manualWalletsFor, rejectManualPayment, saveManualQr, submitManualPayment } from "@/server/services/manual-payment.service";
import { enrol, recordCoursePayment } from "@/server/services/academy.service";
import { startPurchase } from "@/server/services/purchase.service";
import { startMayaCheckout } from "@/server/services/maya-payment.service";
import { applyPromoToEnrollment, createPromo, releaseStaleReservations, repricePendingEnrollmentsTx } from "@/server/services/promo.service";
import { listPurchases } from "@/server/services/purchase-report.service";
import { EVENT_HANDLERS } from "@/server/events/handlers";
import { getStorage, resetStorageForTests } from "@/server/adapters/storage";
import { makeActor } from "@/server/auth/actor";
import { ForbiddenError, NotFoundError } from "@/server/policies/authorize";
import { ROLE_NAMES, type RoleKey } from "@/server/policies/permissions";
import { normalizeReference, type ManualWallet } from "@/lib/manual-payment";
import { resetEnvCache } from "@/server/env";
import { resetRateLimits } from "@/server/auth/rate-limit";

const db = testDb();
const ids: Record<string, string> = {};
const profiles: Record<string, string> = {};
const admin = () => makeActor("ADMIN", { userId: ids.admin });
const sales = () => makeActor("SALES", { userId: ids.sales });
const coach = () => makeActor("COACH", { userId: ids.coach });
const client = () => makeActor("CLIENT", { clientId: "c1" });
const learner = (k: string) => makeActor("AGENT", { userId: ids[k], agentProfileId: profiles[k] });

async function mkUser(key: string, role: RoleKey) {
  const u = await db.user.create({ data: { email: `${key}@hirewise.example`, roleId: (await db.role.findUniqueOrThrow({ where: { key: role } })).id, emailVerifiedAt: new Date() } });
  ids[key] = u.id;
  if (role === "AGENT") profiles[key] = (await db.agentProfile.create({ data: { userId: u.id, displayName: key, headline: "H", primaryRole: "Cold Caller", status: "APPROVED", availabilityStatus: "AVAILABLE", timezone: "Asia/Manila", approvedAt: new Date() } })).id;
}

let seq = 0;
async function mkCourse(over: { priceCents?: number; currency?: string } = {}) {
  seq++;
  return (await db.academyCourse.create({ data: { code: `MP-${seq}`, title: `Course ${seq}`, category: "Sales", description: "A course description long enough to satisfy validation rules.", status: "PUBLISHED", priceCents: over.priceCents ?? 100_000, currency: over.currency ?? "PHP", ownerCoachUserId: ids.coach } })).id;
}
const enrolment = (courseId: string, k: string) => db.courseEnrollment.findUniqueOrThrow({ where: { courseId_agentProfileId: { courseId, agentProfileId: profiles[k] } } });
async function enrolled(k: string, over: { priceCents?: number; currency?: string } = {}) {
  const courseId = await mkCourse(over);
  await enrol(db, learner(k), courseId);
  return enrolment(courseId, k);
}
const newRef = () => `90${String(++seq).padStart(11, "0")}`;
const submit = (k: string, enrollmentId: string, reference = newRef(), wallet: ManualWallet = "GCASH") => submitManualPayment(db, learner(k), { enrollmentId, wallet, reference });
const rowOf = (enrollmentId: string) => db.onlinePayment.findFirstOrThrow({ where: { enrollmentId, provider: "MANUAL_QR" }, orderBy: { createdAt: "desc" } });

async function uploadQr(wallet: ManualWallet) {
  const { key } = await createManualQrUploadUrl(admin(), { wallet, contentType: "image/png", sizeBytes: 100 });
  await getStorage().put(key, Buffer.from("png"), "image/png");
  await saveManualQr(db, admin(), { wallet, key });
  return key;
}

beforeAll(async () => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.MAYA_MODE = "fake";
  process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "hw-qr-"));
  resetEnvCache();
  resetStorageForTests();
  await resetDb(db);
  for (const key of Object.keys(ROLE_NAMES) as RoleKey[]) await db.role.create({ data: { key, name: ROLE_NAMES[key].name } });
  await mkUser("admin", "ADMIN");
  await mkUser("sales", "SALES");
  await mkUser("coach", "COACH");
  for (const k of ["maria", "juan"]) await mkUser(k, "AGENT");
});
beforeEach(() => resetRateLimits());
afterAll(async () => {
  delete process.env.MAYA_MODE;
  resetEnvCache();
  resetStorageForTests();
  await db.$disconnect();
});

describe("QR images", () => {
  it("offers nothing until a QR is uploaded, then only for peso prices, and never exposes the storage key", async () => {
    const php = { currency: "PHP", priceCents: 100 };
    expect(await manualWalletsFor(db, php)).toEqual([]);
    const e = await enrolled("maria");
    await expect(submit("maria", e.id)).rejects.toThrow(/not available/);
    const key = await uploadQr("GCASH");
    expect((await manualWalletsFor(db, php)).map((w) => w.wallet)).toEqual(["GCASH"]);
    await uploadQr("MAYA");
    await saveManualQr(db, admin(), { wallet: "MAYA", accountName: "Hirewise" });
    const wallets = await manualWalletsFor(db, php);
    expect(wallets.map((w) => [w.wallet, w.accountName])).toEqual([["GCASH", ""], ["MAYA", "Hirewise"]]);
    expect(JSON.stringify(wallets)).not.toContain(key);
    expect(await manualWalletsFor(db, { currency: "USD", priceCents: 100 })).toEqual([]);
    expect(await manualWalletsFor(db, { currency: "PHP", priceCents: 0 })).toEqual([]);
    expect(await manualQrImageUrl(db, learner("maria"), "GCASH")).toContain("/api/storage/");
    await expect(manualQrImageUrl(db, client(), "GCASH")).rejects.toThrow(ForbiddenError);
  });

  it("only staff who manage money settings change a QR, and only to a file uploaded for it", async () => {
    for (const a of [sales(), coach(), client(), learner("maria")]) {
      await expect(manualQrSettings(db, a)).rejects.toThrow(ForbiddenError);
      await expect(createManualQrUploadUrl(a, { wallet: "GCASH", contentType: "image/png", sizeBytes: 1 })).rejects.toThrow(ForbiddenError);
      await expect(saveManualQr(db, a, { wallet: "GCASH", key: null })).rejects.toThrow(ForbiddenError);
    }
    await expect(createManualQrUploadUrl(admin(), { wallet: "GCASH", contentType: "image/svg+xml", sizeBytes: 1 })).rejects.toThrow(/PNG/);
    await expect(saveManualQr(db, admin(), { wallet: "GCASH", key: "courses/x/cover/a.png" })).rejects.toThrow(/does not belong/);
    await expect(saveManualQr(db, admin(), { wallet: "GCASH", key: "manual-payment/gcash/missing.png" })).rejects.toThrow(/Upload/);
  });

  it("replacing a QR deletes the old file and changes its address", async () => {
    const before = (await manualQrSettings(db, admin()))[0].imageUrl;
    const oldKey = await uploadQr("GCASH");
    const newKey = await uploadQr("GCASH");
    expect(await getStorage().exists(oldKey)).toBe(false);
    expect(await getStorage().exists(newKey)).toBe(true);
    expect((await manualQrSettings(db, admin()))[0].imageUrl).not.toBe(before);
  });
});

describe("submitting a reference", () => {
  it("reads a reference with spaces or dashes and refuses anything else", () => {
    expect(normalizeReference(" 9012 345-678901 ")).toBe("9012345678901");
    for (const bad of ["", "12345", "ABCDEFGH", "1234567!", "9".repeat(41)]) expect(normalizeReference(bad), bad).toBe("");
  });

  it("keeps the course locked and shows the learner the payment is waiting", async () => {
    const e = await enrolled("maria");
    await expect(submit("maria", e.id, "")).rejects.toThrow(/reference number/);
    await submit("maria", e.id, "9012 345 678901");
    expect(await enrolment(e.courseId, "maria")).toMatchObject({ paymentStatus: "PENDING", paidCents: null });
    expect(await rowOf(e.id)).toMatchObject({ status: "PENDING", providerPaymentId: "9012345678901", amountMinor: 100_000, currency: "PHP" });
    expect((await manualPaymentForLearner(db, learner("maria"), e.id)).waiting).toMatchObject({ reference: "9012345678901", walletLabel: "GCash" });
    await expect(submit("maria", e.id)).rejects.toThrow(/already waiting/);
    // The same reference cannot pay for anything else, by anyone.
    const other = await enrolled("juan");
    await expect(submit("juan", other.id, "9012345678901")).rejects.toThrow(/already submitted/);
  });

  it("is for the learner's own unpaid peso enrolment only", async () => {
    const e = await enrolled("maria");
    await expect(submit("juan", e.id)).rejects.toThrow(NotFoundError);
    await expect(manualPaymentForLearner(db, learner("juan"), e.id)).rejects.toThrow(NotFoundError);
    for (const a of [admin(), coach(), client()]) await expect(submitManualPayment(db, a, { enrollmentId: e.id, wallet: "GCASH", reference: newRef() })).rejects.toThrow(ForbiddenError);
    const usd = await enrolled("maria", { currency: "USD" });
    await expect(submit("maria", usd.id)).rejects.toThrow(/not available/);
    const free = await enrolled("maria", { priceCents: 0 });
    await expect(submit("maria", free.id)).rejects.toThrow(/does not need/);
  });

  it("two submissions at once open only one review", async () => {
    const e = await enrolled("maria");
    const r = await Promise.allSettled([submit("maria", e.id), submit("maria", e.id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await db.onlinePayment.count({ where: { enrollmentId: e.id } })).toBe(1);
  });

  it("the checkout screen enrols and leads to the QR code; a waiting payment blocks a second checkout", async () => {
    const course = await mkCourse();
    expect(await startPurchase(db, learner("maria"), { courseId: course, method: "MANUAL_QR" })).toEqual({ kind: "MANUAL_QR" });
    const e = await enrolment(course, "maria");
    await submit("maria", e.id);
    await expect(startMayaCheckout(db, learner("maria"), e.id)).rejects.toThrow(/waiting for approval/);
  });
});

describe("staff decisions", () => {
  it("approving opens the course once, as a staff-recorded payment with its coach earning", async () => {
    const e = await enrolled("maria", { priceCents: 249_900 });
    const ref = newRef();
    await submit("maria", e.id, ref);
    const row = await rowOf(e.id);
    expect((await listManualPayments(db, admin())).waiting.find((p) => p.id === row.id)).toMatchObject({ reference: ref, amountMinor: 249_900, buyerName: "maria", alreadySettled: false });
    await approveManualPayment(db, admin(), row.id);
    expect(await enrolment(e.courseId, "maria")).toMatchObject({ paymentStatus: "PAID", paidCents: 249_900, paymentReference: ref, paymentRecordedById: ids.admin });
    expect(await db.coachEarning.findFirstOrThrow({ where: { enrollmentId: e.id } })).toMatchObject({ coachUserId: ids.coach, saleAmount: 249_900, gatewayFee: 0 });
    await expect(approveManualPayment(db, admin(), row.id)).rejects.toThrow(/already decided/);
    await expect(rejectManualPayment(db, admin(), row.id, "changed my mind")).rejects.toThrow(/already decided/);
    expect(await db.auditLog.count({ where: { action: "MANUAL_PAYMENT_APPROVED", entityId: row.id } })).toBe(1);
    const report = await listPurchases(db, admin(), { method: "MANUAL_QR" });
    expect(report.purchases.map((p) => [p.id, p.method, p.reference])).toEqual([[e.id, "MANUAL_QR", ref]]);
  });

  it("rejecting keeps the course locked, tells the learner why, and lets them use the same reference again", async () => {
    const e = await enrolled("maria");
    const ref = newRef();
    await submit("maria", e.id, ref);
    const row = await rowOf(e.id);
    await expect(rejectManualPayment(db, admin(), row.id, " ")).rejects.toThrow(/reason/);
    await rejectManualPayment(db, admin(), row.id, "Not in the account yet.");
    expect((await enrolment(e.courseId, "maria")).paymentStatus).toBe("PENDING");
    const mine = await manualPaymentForLearner(db, learner("maria"), e.id);
    expect(mine.waiting).toBeNull();
    expect(mine.declined).toMatchObject({ reference: ref, reason: "Not in the account yet." });
    const event = await db.outboxEvent.findFirstOrThrow({ where: { type: "MANUAL_PAYMENT_REJECTED" }, orderBy: { createdAt: "desc" } });
    await EVENT_HANDLERS.MANUAL_PAYMENT_REJECTED(db, event.payload as never);
    expect((await db.notification.findFirstOrThrow({ where: { userId: ids.maria, type: "MANUAL_PAYMENT_REJECTED" } })).body).toContain("Not in the account yet.");
    await submit("maria", e.id, ref);
    await approveManualPayment(db, admin(), (await rowOf(e.id)).id);
    expect((await enrolment(e.courseId, "maria")).paymentStatus).toBe("PAID");
  });

  it("only staff who record payments see or decide them", async () => {
    const e = await enrolled("maria");
    await submit("maria", e.id);
    const { id } = await rowOf(e.id);
    for (const a of [coach(), client(), learner("maria")]) {
      await expect(listManualPayments(db, a)).rejects.toThrow(ForbiddenError);
      await expect(approveManualPayment(db, a, id)).rejects.toThrow(ForbiddenError);
      await expect(rejectManualPayment(db, a, id, "no")).rejects.toThrow(ForbiddenError);
    }
    expect((await rowOf(e.id)).status).toBe("PENDING");
    await expect(approveManualPayment(db, admin(), "missing")).rejects.toThrow(NotFoundError);
  });

  it("a course settled another way meanwhile is never paid twice: the payment can only be closed, silently", async () => {
    const e = await enrolled("maria");
    await submit("maria", e.id);
    const { id } = await rowOf(e.id);
    await recordCoursePayment(db, admin(), e.id, { paid: "1000", waived: false });
    await expect(approveManualPayment(db, admin(), id)).rejects.toThrow(/another way/);
    expect((await listManualPayments(db, admin())).waiting.find((p) => p.id === id)?.alreadySettled).toBe(true);
    const events = await db.outboxEvent.count({ where: { type: "MANUAL_PAYMENT_REJECTED" } });
    await rejectManualPayment(db, admin(), id, "Same payment");
    expect((await rowOf(e.id)).status).toBe("CANCELLED");
    expect(await db.outboxEvent.count({ where: { type: "MANUAL_PAYMENT_REJECTED" } })).toBe(events);
  });

  it("tells Admins there is a payment to check, in the app and by email to their account address", async () => {
    const e = await enrolled("maria");
    const ref = newRef();
    await submit("maria", e.id, ref);
    const event = await db.outboxEvent.findFirstOrThrow({ where: { type: "MANUAL_PAYMENT_SUBMITTED" }, orderBy: { createdAt: "desc" } });
    await EVENT_HANDLERS.MANUAL_PAYMENT_SUBMITTED(db, event.payload as never);
    expect((await db.notification.findFirstOrThrow({ where: { userId: ids.admin, type: "MANUAL_PAYMENT_SUBMITTED" }, orderBy: { createdAt: "desc" } })).body).toContain(ref);
    const mail = (await db.job.findMany({ where: { type: "SEND_EMAIL" } })).map((j) => j.payload as { to: string; subject: string; text: string }).filter((m) => m.text.includes(ref));
    expect(mail.map((m) => m.to)).toEqual(["admin@hirewise.example"]);
    expect(mail[0].subject).toContain("QR payment to check");
  });
});

describe("the price while a payment waits", () => {
  it("a price change keeps the payment, and approving records the amount the learner was asked for", async () => {
    const e = await enrolled("maria");
    await submit("maria", e.id);
    await db.$transaction((tx) => repricePendingEnrollmentsTx(tx, admin(), { id: e.courseId, priceCents: 150_000, currency: "PHP" }));
    const row = await rowOf(e.id);
    expect(row.status).toBe("PENDING");
    await approveManualPayment(db, admin(), row.id);
    expect(await enrolment(e.courseId, "maria")).toMatchObject({ paymentStatus: "PAID", paidCents: 100_000 });
  });

  it("a promo code cannot change under it, and its reservation does not lapse", async () => {
    const e = await enrolled("maria");
    await createPromo(db, makeActor("SUPER_ADMIN", { userId: ids.admin }), { code: "QRTWENTY", label: "20 off", discountType: "PERCENT", percent: "20", appliesTo: "ALL_COURSES", courseIds: [], perLearnerLimit: "1" });
    await applyPromoToEnrollment(db, learner("maria"), e.id, "QRTWENTY");
    await submit("maria", e.id);
    await expect(applyPromoToEnrollment(db, learner("maria"), e.id, "QRTWENTY")).rejects.toThrow(/waiting for approval/);
    expect(await releaseStaleReservations(db, new Date(Date.now() + 30 * 86_400_000))).toBe(0);
    await approveManualPayment(db, admin(), (await rowOf(e.id)).id);
    expect(await enrolment(e.courseId, "maria")).toMatchObject({ paymentStatus: "PAID", paidCents: 80_000 });
    expect((await db.promoRedemption.findFirstOrThrow({ where: { enrollmentId: e.id } })).status).toBe("CONSUMED");
  });
});
