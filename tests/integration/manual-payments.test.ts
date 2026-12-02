import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { testDb, resetDb } from "../setup/db";
import { approveManualPayment, createProofUploadUrl, createQrUploadUrl, getManualPaymentPanel, getPaymentDetailsForAdmin, listManualPayments, manualPaymentProofUrl, rejectManualPayment, savePaymentDetails, submitManualPayment } from "@/server/services/manual-payment.service";
import { recordCoursePayment } from "@/server/services/academy.service";
import { getStorage, resetStorageForTests } from "@/server/adapters/storage";
import { resetEnvCache } from "@/server/env";
import { resetRateLimits } from "@/server/auth/rate-limit";
import { runWorkerOnce } from "@/server/jobs/worker";
import { makeActor } from "@/server/auth/actor";
import { ForbiddenError, NotFoundError } from "@/server/policies/authorize";
import { UserMessageError } from "@/server/policies/user-message-error";
import { ROLE_NAMES, type RoleKey } from "@/server/policies/permissions";
import { paymentCodeFor } from "@/lib/manual-payment";

const db = testDb();
const ids: Record<string, string> = {};
const profiles: Record<string, string> = {};
let dir = "";
let seq = 0;

const owner = () => makeActor("SUPER_ADMIN", { userId: ids.owner });
const admin = () => makeActor("ADMIN", { userId: ids.admin });
const sales = () => makeActor("SALES", { userId: ids.sales });
const talent = (k: string) => makeActor("AGENT", { userId: ids[k], agentProfileId: profiles[k] });
const outsiders = () => [makeActor("COACH", { userId: ids.coach }), makeActor("RECRUITER", { userId: ids.recruiter }), talent("ana")];

async function mkUser(key: string, email: string, role: RoleKey, name?: string) {
  const u = await db.user.create({ data: { email, roleId: (await db.role.findUniqueOrThrow({ where: { key: role } })).id, emailVerifiedAt: new Date() } });
  ids[key] = u.id;
  if (name) profiles[key] = (await db.agentProfile.create({ data: { userId: u.id, displayName: name, headline: "H", primaryRole: "Cold Caller", status: "APPROVED", availabilityStatus: "AVAILABLE", timezone: "Asia/Manila", approvedAt: new Date() } })).id;
}

/** A new PHP 25 course with the buyer enrolled and waiting to pay. */
async function pending(buyer: string) {
  const c = await db.academyCourse.create({ data: { code: `MP-${++seq}`, title: `Manual course ${seq}`, category: "Sales", description: "A course description long enough.", ownerCoachUserId: ids.coach, status: "PUBLISHED", priceCents: 2500, currency: "PHP" } });
  const e = await db.courseEnrollment.create({ data: { courseId: c.id, agentProfileId: profiles[buyer], paymentStatus: "PENDING", priceCents: 2500, currency: "PHP" } });
  return { course: c, enrollment: e };
}

/** Puts a screenshot in storage under the key the service would hand out, as the browser's upload does. */
async function uploadProof(buyer: string, enrollmentId: string) {
  const up = await createProofUploadUrl(db, talent(buyer), enrollmentId, { contentType: "image/png", sizeBytes: 1000 });
  await getStorage().put(up.key, Buffer.from("png"), "image/png");
  return up.key;
}

const ref = () => `GC${String(++seq).padStart(8, "0")}`;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "hw-manual-"));
  process.env.APP_URL = "http://localhost:3000";
  process.env.STORAGE_DRIVER = "local";
  process.env.STORAGE_LOCAL_DIR = dir;
  resetEnvCache();
  resetStorageForTests();
  resetRateLimits();
  await resetDb(db);
  for (const key of Object.keys(ROLE_NAMES) as RoleKey[]) await db.role.create({ data: { key, name: ROLE_NAMES[key].name } });
  await mkUser("owner", "owner@hirewise.example", "SUPER_ADMIN");
  await mkUser("admin", "admin@hirewise.example", "ADMIN");
  await mkUser("sales", "sales@hirewise.example", "SALES");
  await mkUser("coach", "coach@hirewise.example", "COACH");
  await mkUser("recruiter", "rec@hirewise.example", "RECRUITER");
  await mkUser("ana", "ana@hirewise.example", "AGENT", "Ana Cruz");
  await mkUser("ben", "ben@hirewise.example", "AGENT", "Ben Reyes");
  await mkUser("cy", "cy@hirewise.example", "AGENT", "Cy Lopez");
});

afterAll(async () => {
  resetStorageForTests();
  rmSync(dir, { recursive: true, force: true });
  await db.$disconnect();
});

describe("payment details (Admin)", () => {
  it("only the owner (settings.manage) may read or save them, not even an Admin or Sales, and they cannot be switched on with nothing to pay to", async () => {
    for (const a of [...outsiders(), admin(), sales()]) {
      await expect(getPaymentDetailsForAdmin(db, a)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(savePaymentDetails(db, a, { enabled: true, gcashNumber: "0917 000 0000" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(createQrUploadUrl(db, a, { contentType: "image/png", sizeBytes: 100 })).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(savePaymentDetails(db, owner(), { enabled: true })).rejects.toThrow(/Add a GCash number/);
    await savePaymentDetails(db, owner(), { enabled: false, gcashNumber: "0917 000 0000", gcashName: "Hirewise Connect", instructions: "Checked within one business day." });
    expect(await getPaymentDetailsForAdmin(db, owner())).toMatchObject({ enabled: false, gcashNumber: "0917 000 0000", hasQr: false });
  });

  it("a QR image must be a small image uploaded first; it can be replaced and removed", async () => {
    await expect(createQrUploadUrl(db, owner(), { contentType: "application/pdf", sizeBytes: 100 })).rejects.toBeInstanceOf(UserMessageError);
    await expect(createQrUploadUrl(db, owner(), { contentType: "image/png", sizeBytes: 3 * 1024 * 1024 })).rejects.toThrow(/too large/);
    await expect(savePaymentDetails(db, owner(), { enabled: false, gcashNumber: "0917 000 0000" }, "someone-elses/file.png")).rejects.toThrow(/not a payment QR/);
    const up = await createQrUploadUrl(db, owner(), { contentType: "image/png", sizeBytes: 500 });
    await expect(savePaymentDetails(db, owner(), { enabled: false, gcashNumber: "0917 000 0000" }, up.key)).rejects.toThrow(/Upload the QR image/);
    await getStorage().put(up.key, Buffer.from("png"), "image/png");
    await savePaymentDetails(db, owner(), { enabled: true, gcashNumber: "0917 000 0000", gcashName: "Hirewise Connect" }, up.key);
    const d = await getPaymentDetailsForAdmin(db, owner());
    expect(d).toMatchObject({ enabled: true, hasQr: true });
    expect(d.qrUrl).toBeTruthy();
    expect(JSON.stringify(d)).not.toContain("payment-details/");
    await savePaymentDetails(db, owner(), { enabled: true, gcashNumber: "0917 000 0000" }, null);
    expect((await getPaymentDetailsForAdmin(db, owner())).hasQr).toBe(false);
    expect(await getStorage().exists(up.key)).toBe(false);
  });
});

describe("the buyer's view", () => {
  it("sees where to pay and their own code, and nobody else's enrolment", async () => {
    const { enrollment } = await pending("ana");
    const panel = await getManualPaymentPanel(db, talent("ana"), enrollment.id);
    expect(panel).toMatchObject({ enrollmentId: enrollment.id, code: paymentCodeFor(enrollment.id), claim: null });
    expect(panel!.details).toMatchObject({ gcashNumber: "0917 000 0000", gcashName: "" });
    await expect(getManualPaymentPanel(db, talent("ben"), enrollment.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getManualPaymentPanel(db, sales(), enrollment.id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("is hidden while manual payments are off", async () => {
    const { enrollment } = await pending("ana");
    await savePaymentDetails(db, owner(), { enabled: false, gcashNumber: "0917 000 0000" });
    expect(await getManualPaymentPanel(db, talent("ana"), enrollment.id)).toBeNull();
    await expect(submitManualPayment(db, talent("ana"), enrollment.id, { reference: ref() })).rejects.toThrow(/not available/);
    await savePaymentDetails(db, owner(), { enabled: true, gcashNumber: "0917 000 0000" });
  });
});

describe("sending a payment", () => {
  it("needs a reference number, a screenshot, or both, and a reference that looks like one", async () => {
    const { enrollment } = await pending("ana");
    await expect(submitManualPayment(db, talent("ana"), enrollment.id, {})).rejects.toThrow();
    await expect(submitManualPayment(db, talent("ana"), enrollment.id, { reference: "12" })).rejects.toThrow();
    expect(await db.manualPayment.count({ where: { enrollmentId: enrollment.id } })).toBe(0);
  });

  it("a reference alone is enough, and it starts a review without unlocking anything", async () => {
    const { enrollment } = await pending("ana");
    const r = ref();
    const claim = await submitManualPayment(db, talent("ana"), enrollment.id, { reference: ` ${r.slice(0, 4)} ${r.slice(4)} ` });
    expect(claim).toMatchObject({ status: "SUBMITTED", reference: r, hasProof: false });
    const row = await db.manualPayment.findFirstOrThrow({ where: { enrollmentId: enrollment.id } });
    expect(row).toMatchObject({ amountMinor: 2500, currency: "PHP", paymentCode: paymentCodeFor(enrollment.id) });
    expect((await db.courseEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).paymentStatus).toBe("PENDING");
    expect(await db.auditLog.count({ where: { action: "MANUAL_PAYMENT_SUBMITTED", entityId: row.id } })).toBe(1);
    // A second claim while one is under review is refused with a plain message.
    await expect(submitManualPayment(db, talent("ana"), enrollment.id, { reference: ref() })).rejects.toThrow(/already sent a payment/);
    expect((await getManualPaymentPanel(db, talent("ana"), enrollment.id))!.claim?.status).toBe("SUBMITTED");
  });

  it("a screenshot alone is enough, but it must be the buyer's own upload for this enrolment", async () => {
    const { enrollment } = await pending("ben");
    const other = await pending("cy");
    await expect(submitManualPayment(db, talent("ben"), enrollment.id, { proofKey: `manual-payments/${other.enrollment.id}/2026-12-02/x.png` })).rejects.toThrow(/does not belong/);
    await expect(submitManualPayment(db, talent("ben"), enrollment.id, { proofKey: `manual-payments/${enrollment.id}/2026-12-02/missing.png` })).rejects.toThrow(/Upload the screenshot/);
    await expect(createProofUploadUrl(db, talent("ben"), enrollment.id, { contentType: "application/pdf", sizeBytes: 100 })).rejects.toThrow(/PNG, JPG, or WebP/);
    await expect(createProofUploadUrl(db, talent("ben"), enrollment.id, { contentType: "image/png", sizeBytes: 9 * 1024 * 1024 })).rejects.toThrow(/too large/);
    await expect(createProofUploadUrl(db, talent("cy"), enrollment.id, { contentType: "image/png", sizeBytes: 100 })).rejects.toBeInstanceOf(NotFoundError);
    const key = await uploadProof("ben", enrollment.id);
    expect(await submitManualPayment(db, talent("ben"), enrollment.id, { proofKey: key })).toMatchObject({ status: "SUBMITTED", reference: null, hasProof: true });
  });

  it("a reference number can back only one live payment, however it is typed, and is free again after a rejection", async () => {
    const a = await pending("ana");
    const b = await pending("ben");
    const r = ref();
    await submitManualPayment(db, talent("ana"), a.enrollment.id, { reference: r });
    await expect(submitManualPayment(db, talent("ben"), b.enrollment.id, { reference: r.toLowerCase().replace(/(.{4})/g, "$1 ") })).rejects.toThrow(/already used/);
    const claim = await db.manualPayment.findFirstOrThrow({ where: { enrollmentId: a.enrollment.id } });
    await rejectManualPayment(db, admin(), claim.id, "Amount did not match");
    expect(await submitManualPayment(db, talent("ben"), b.enrollment.id, { reference: r })).toMatchObject({ status: "SUBMITTED" });
  });
});

describe("staff review", () => {
  it("approving settles the enrolment as paid through the shared settlement, exactly once", async () => {
    const { enrollment, course } = await pending("cy");
    const r = ref();
    await submitManualPayment(db, talent("cy"), enrollment.id, { reference: r });
    const claim = await db.manualPayment.findFirstOrThrow({ where: { enrollmentId: enrollment.id } });
    const queue = await listManualPayments(db, sales(), "SUBMITTED");
    expect(queue.find((c) => c.id === claim.id)).toMatchObject({ buyerName: "Cy Lopez", courseTitle: course.title, reference: r, hasProof: false, canApprove: true });

    await approveManualPayment(db, sales(), claim.id);
    const paid = await db.courseEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } });
    expect(paid).toMatchObject({ paymentStatus: "PAID", paidCents: 2500, paymentReference: r, paymentRecordedById: ids.sales });
    expect((await db.manualPayment.findUniqueOrThrow({ where: { id: claim.id } })).status).toBe("APPROVED");
    expect(await db.coachEarning.count({ where: { enrollmentId: enrollment.id } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: "MANUAL_PAYMENT_APPROVED", entityId: claim.id } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: "COURSE_PAYMENT_RECORDED", entityId: enrollment.id } })).toBe(1);
    await expect(approveManualPayment(db, admin(), claim.id)).rejects.toThrow(/already decided/);
    await expect(rejectManualPayment(db, admin(), claim.id, "Too late")).rejects.toThrow(/already decided/);
  });

  it("two staff approving at the same moment settle the sale once", async () => {
    const { enrollment } = await pending("ana");
    await submitManualPayment(db, talent("ana"), enrollment.id, { reference: ref() });
    const claim = await db.manualPayment.findFirstOrThrow({ where: { enrollmentId: enrollment.id, status: "SUBMITTED" } });
    const results = await Promise.allSettled([approveManualPayment(db, admin(), claim.id), approveManualPayment(db, sales(), claim.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.coachEarning.count({ where: { enrollmentId: enrollment.id } })).toBe(1);
    expect(await db.auditLog.count({ where: { action: "COURSE_PAYMENT_RECORDED", entityId: enrollment.id } })).toBe(1);
  });

  it("rejecting needs a reason, tells the buyer why, and lets them send it again", async () => {
    const { enrollment } = await pending("ben");
    await submitManualPayment(db, talent("ben"), enrollment.id, { reference: ref() });
    const claim = await db.manualPayment.findFirstOrThrow({ where: { enrollmentId: enrollment.id } });
    await expect(rejectManualPayment(db, admin(), claim.id, " ")).rejects.toBeInstanceOf(UserMessageError);
    await rejectManualPayment(db, admin(), claim.id, "No payment of PHP 25 reached our GCash");
    expect((await db.courseEnrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).paymentStatus).toBe("PENDING");
    const panel = await getManualPaymentPanel(db, talent("ben"), enrollment.id);
    expect(panel!.claim).toMatchObject({ status: "REJECTED", rejectReason: "No payment of PHP 25 reached our GCash" });
    await runWorkerOnce(db);
    await runWorkerOnce(db);
    expect(await db.notification.count({ where: { userId: ids.ben, type: "MANUAL_PAYMENT_REJECTED" } })).toBe(1);
    expect(await db.notification.count({ where: { userId: ids.sales, type: "MANUAL_PAYMENT_SUBMITTED" } })).toBeGreaterThan(0);
    expect(await submitManualPayment(db, talent("ben"), enrollment.id, { reference: ref() })).toMatchObject({ status: "SUBMITTED" });
  });

  it("will not approve when the course was paid another way or its price changed, and leaves the claim open", async () => {
    const paidElsewhere = await pending("ana");
    await submitManualPayment(db, talent("ana"), paidElsewhere.enrollment.id, { reference: ref() });
    const claimA = await db.manualPayment.findFirstOrThrow({ where: { enrollmentId: paidElsewhere.enrollment.id } });
    await recordCoursePayment(db, admin(), paidElsewhere.enrollment.id, { paid: "25", reference: "BANK-1", waived: false });
    const view = (await listManualPayments(db, admin(), "SUBMITTED")).find((c) => c.id === claimA.id)!;
    expect(view.canApprove).toBe(false);
    expect(view.approveBlockedReason).toMatch(/no longer waiting for payment/);
    await expect(approveManualPayment(db, admin(), claimA.id)).rejects.toThrow(/no longer waiting for payment/);
    expect((await db.manualPayment.findUniqueOrThrow({ where: { id: claimA.id } })).status).toBe("SUBMITTED");

    const repriced = await pending("cy");
    await submitManualPayment(db, talent("cy"), repriced.enrollment.id, { reference: ref() });
    const claimB = await db.manualPayment.findFirstOrThrow({ where: { enrollmentId: repriced.enrollment.id } });
    await db.courseEnrollment.update({ where: { id: repriced.enrollment.id }, data: { priceCents: 3000 } });
    await expect(approveManualPayment(db, admin(), claimB.id)).rejects.toThrow(/price changed/);
    expect((await db.courseEnrollment.findUniqueOrThrow({ where: { id: repriced.enrollment.id } })).paymentStatus).toBe("PENDING");
    expect((await db.manualPayment.findUniqueOrThrow({ where: { id: claimB.id } })).status).toBe("SUBMITTED");
  });
});

describe("who may do what", () => {
  it("only staff who record course payments can list, approve, reject, or open a screenshot", async () => {
    const { enrollment } = await pending("ben");
    const key = await uploadProof("ben", enrollment.id);
    await submitManualPayment(db, talent("ben"), enrollment.id, { proofKey: key });
    const claim = await db.manualPayment.findFirstOrThrow({ where: { enrollmentId: enrollment.id } });
    for (const a of outsiders()) {
      await expect(listManualPayments(db, a)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(approveManualPayment(db, a, claim.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(rejectManualPayment(db, a, claim.id, "no")).rejects.toBeInstanceOf(ForbiddenError);
      await expect(manualPaymentProofUrl(db, a, claim.id)).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await manualPaymentProofUrl(db, sales(), claim.id)).toContain("http");
    const noProof = await db.manualPayment.findFirstOrThrow({ where: { proofKey: null } });
    await expect(manualPaymentProofUrl(db, admin(), noProof.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("no view carries an email, a storage key, or another buyer's detail", async () => {
    const staff = JSON.stringify(await listManualPayments(db, admin()));
    for (const forbidden of ["@hirewise.example", "proofKey", "manual-payments/", "payment-details/", "userId"]) expect(staff).not.toContain(forbidden);
    const { enrollment } = await pending("cy");
    const buyer = JSON.stringify(await getManualPaymentPanel(db, talent("cy"), enrollment.id));
    for (const forbidden of ["@hirewise.example", "proofKey", "manual-payments/", "reviewedById"]) expect(buyer).not.toContain(forbidden);
  });
});
