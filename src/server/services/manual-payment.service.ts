import { createHash } from "node:crypto";
import { z } from "zod";
import type { Db, PrismaClient } from "@/server/db/types";
import type { Actor } from "@/server/auth/actor";
import { authorize, ForbiddenError, NotFoundError } from "@/server/policies/authorize";
import { UserMessageError } from "@/server/policies/user-message-error";
import { academyRepository } from "@/server/repositories/academy.repository";
import { manualPaymentRepository } from "@/server/repositories/manual-payment.repository";
import { settingRepository } from "@/server/repositories/setting.repository";
import { audit } from "@/server/audit/audit";
import { publishEvent } from "@/server/events/outbox";
import { rateLimit } from "@/server/auth/rate-limit";
import { getStorage, newStorageKey } from "@/server/adapters/storage";
import { toManualPaymentLearnerView, toManualPaymentStaffView } from "@/server/views/manual-payment.views";
import { MANUAL_PAYMENT_CURRENCY, MANUAL_WALLETS, MANUAL_WALLET_LABEL, QR_IMAGE_MAX_BYTES, QR_IMAGE_MIMES, normalizeReference, qrImagePath, qrKeyPrefix, type ManualWallet } from "@/lib/manual-payment";
import { settleEnrollmentPaymentTx } from "./academy.service";
import { getSetting, type SettingValue } from "./setting.service";

/**
 * Manual QR payments. A learner pays Hirewise's own GCash or Maya QR and enters the reference number; nothing opens
 * until staff have seen the money and approve it. Approval settles through `settleEnrollmentPaymentTx` as a staff-recorded
 * payment, so access, audit, the coach earning and the referral commission are those of a payment recorded by hand.
 */

type QrSettings = SettingValue<"manualPayment">;
export type ManualWalletView = { wallet: ManualWallet; label: string; accountName: string; imageUrl: string };

const slot = (s: QrSettings, w: ManualWallet) => (w === "GCASH" ? s.gcash : s.maya);
const imageUrl = (w: ManualWallet, key: string) => qrImagePath(w, createHash("sha256").update(key).digest("hex").slice(0, 12));

function walletViews(s: QrSettings): ManualWalletView[] {
  return MANUAL_WALLETS.flatMap((w) => {
    const { imageKey, accountName } = slot(s, w);
    return imageKey ? [{ wallet: w, label: MANUAL_WALLET_LABEL[w], accountName, imageUrl: imageUrl(w, imageKey) }] : [];
  });
}

/** The QR codes a purchase can be paid with. Empty when no QR is uploaded, the price is not in PHP, or there is nothing to pay. */
export async function manualWalletsFor(db: Db | PrismaClient, p: { currency: string; priceCents: number }): Promise<ManualWalletView[]> {
  if (p.currency !== MANUAL_PAYMENT_CURRENCY || p.priceCents <= 0) return [];
  return walletViews(await getSetting(db, "manualPayment"));
}

async function ownEnrollment(db: Db | PrismaClient, actor: Actor, enrollmentId: string) {
  if (actor.role !== "AGENT" || !actor.agentProfileId) throw new ForbiddenError("Only talent pay for courses.");
  const e = await academyRepository.findEnrollmentById(db, enrollmentId);
  if (!e || e.agentProfileId !== actor.agentProfileId) throw new NotFoundError();
  return e;
}

/** What the learner's own payment screen needs: the QR codes, and the reference waiting for approval or last turned down. */
export async function manualPaymentForLearner(db: PrismaClient, actor: Actor, enrollmentId: string) {
  const e = await ownEnrollment(db, actor, enrollmentId);
  if (e.paymentStatus !== "PENDING") return { wallets: [], waiting: null, declined: null };
  const [wallets, last] = await Promise.all([manualWalletsFor(db, e), manualPaymentRepository.latestForEnrollment(db, e.id)]);
  return {
    wallets,
    waiting: last?.status === "PENDING" ? toManualPaymentLearnerView(last) : null,
    declined: last?.status === "FAILED" ? toManualPaymentLearnerView(last) : null,
  };
}

export const manualPaymentInputSchema = z.object({
  enrollmentId: z.string().min(1),
  wallet: z.enum(MANUAL_WALLETS, "Choose where you sent the payment."),
  reference: z.string().trim().min(1, "Enter the reference number from your payment receipt.").transform(normalizeReference).refine((v) => v !== "", "Enter the reference number exactly as it appears on your receipt."),
});

const isUniqueViolation = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";

/** The learner has paid and enters the reference. The enrolment stays unpaid; staff are told to check the account. */
export async function submitManualPayment(db: PrismaClient, actor: Actor, raw: z.input<typeof manualPaymentInputSchema>) {
  if (actor.role !== "AGENT" || !actor.agentProfileId) throw new ForbiddenError("Only talent pay for courses.");
  const input = manualPaymentInputSchema.parse(raw);
  rateLimit(`manual-payment:${actor.userId}`, 10, 60 * 60_000);
  try {
    await db.$transaction(async (tx) => {
      await manualPaymentRepository.lockEnrollment(tx, input.enrollmentId);
      const e = await ownEnrollment(tx, actor, input.enrollmentId);
      if (e.paymentStatus !== "PENDING") throw new UserMessageError("This course does not need a payment.");
      if (!(await manualWalletsFor(tx, e)).some((w) => w.wallet === input.wallet)) throw new UserMessageError("This QR payment is not available for this course.");
      if (await manualPaymentRepository.findWaiting(tx, e.id)) throw new UserMessageError("Your payment is already waiting for approval.");
      const row = await manualPaymentRepository.create(tx, { enrollmentId: e.id, amountMinor: e.priceCents, currency: e.currency, reference: input.reference, wallet: input.wallet });
      await audit(tx, { actor, action: "MANUAL_PAYMENT_SUBMITTED", entityType: "OnlinePayment", entityId: row.id, newValue: { enrollmentId: e.id, wallet: input.wallet, reference: input.reference, amountMinor: e.priceCents, currency: e.currency } });
      await publishEvent(tx, "MANUAL_PAYMENT_SUBMITTED", { paymentId: row.id, courseTitle: e.course.title, buyerName: e.agentProfile.displayName, walletLabel: MANUAL_WALLET_LABEL[input.wallet], reference: input.reference, amountMinor: e.priceCents, currency: e.currency });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new UserMessageError("This reference number was already submitted. Check your receipt and try again.");
    throw err;
  }
}

/** Refuses to start an online checkout while staff are checking a manual payment, so nobody pays twice. */
export async function assertNoManualPaymentWaiting(db: Db | PrismaClient, enrollmentId: string) {
  if (await manualPaymentRepository.findWaiting(db, enrollmentId)) throw new UserMessageError("Your QR payment is already waiting for approval, so there is nothing more to pay right now.");
}

// Staff

export async function listManualPayments(db: PrismaClient, actor: Actor) {
  authorize(actor, "course.payment.record");
  const [waiting, decided] = await Promise.all([manualPaymentRepository.listWaiting(db), manualPaymentRepository.listDecided(db)]);
  return { waiting: waiting.map(toManualPaymentStaffView), decided: decided.map(toManualPaymentStaffView) };
}

const alreadyDecided = () => new UserMessageError("This payment was already decided. Refresh the page.");

/** Staff have seen the money: records the payment at the amount the learner was asked for and opens the course. */
export async function approveManualPayment(db: PrismaClient, actor: Actor, id: string) {
  authorize(actor, "course.payment.record");
  const row = await manualPaymentRepository.findById(db, id);
  if (!row) throw new NotFoundError();
  await db.$transaction(async (tx) => {
    if ((await manualPaymentRepository.decide(tx, id, { status: "PAID" })) !== 1) throw alreadyDecided();
    const e = await academyRepository.findEnrollmentById(tx, row.enrollmentId);
    if (!e) throw new NotFoundError();
    if (e.paymentStatus !== "PENDING") throw new UserMessageError("This course was already paid or opened another way. Close this payment, and return the money if it was paid twice.");
    if (e.currency !== row.currency) throw new UserMessageError("The course currency changed after this payment was sent. Record it under Payments instead.");
    await settleEnrollmentPaymentTx(tx, actor, e, { paidCents: row.amountMinor, reference: row.providerPaymentId, waived: false, recordedById: actor.userId, channel: "STAFF", gatewayFeeMinor: 0 });
    await audit(tx, { actor, action: "MANUAL_PAYMENT_APPROVED", entityType: "OnlinePayment", entityId: id, newValue: { enrollmentId: e.id, reference: row.providerPaymentId, amountMinor: row.amountMinor, currency: row.currency } });
  });
}

/**
 * The money did not arrive, or the reference is wrong: the learner is told why and can enter a reference again. When the
 * course was meanwhile settled another way there is nothing to tell the learner, so the payment is only closed.
 */
export async function rejectManualPayment(db: PrismaClient, actor: Actor, id: string, rawReason: string) {
  authorize(actor, "course.payment.record");
  const reason = rawReason.trim().slice(0, 300);
  if (reason.length < 3) throw new UserMessageError("Give a reason (at least 3 characters).");
  const row = await manualPaymentRepository.findById(db, id);
  if (!row) throw new NotFoundError();
  const closing = row.enrollment.paymentStatus !== "PENDING";
  await db.$transaction(async (tx) => {
    if ((await manualPaymentRepository.decide(tx, id, { status: closing ? "CANCELLED" : "FAILED", reason })) !== 1) throw alreadyDecided();
    await audit(tx, { actor, action: "MANUAL_PAYMENT_REJECTED", entityType: "OnlinePayment", entityId: id, newValue: { enrollmentId: row.enrollmentId, reference: row.providerPaymentId, closed: closing }, reason });
    if (!closing) await publishEvent(tx, "MANUAL_PAYMENT_REJECTED", { paymentId: id, courseTitle: row.enrollment.course.title, agentUserId: row.enrollment.agentProfile.userId, agentEmail: row.enrollment.agentProfile.user.email, reference: row.providerPaymentId ?? "", reason });
  });
}

// QR images: where learners send money, so only staff who manage money settings (`wallet.manage`: Admin, Super Admin) change them.

export async function manualQrSettings(db: PrismaClient, actor: Actor) {
  authorize(actor, "wallet.manage");
  const s = await getSetting(db, "manualPayment");
  return MANUAL_WALLETS.map((w) => {
    const { imageKey, accountName } = slot(s, w);
    return { wallet: w, label: MANUAL_WALLET_LABEL[w], accountName, imageUrl: imageKey ? imageUrl(w, imageKey) : null };
  });
}

export const qrUploadRequestSchema = z.object({ wallet: z.enum(MANUAL_WALLETS), contentType: z.string(), sizeBytes: z.number().int().positive() });

/** Step 1 of a QR upload: a presigned PUT. Nothing changes for learners until `saveManualQr`. */
export async function createManualQrUploadUrl(actor: Actor, raw: z.input<typeof qrUploadRequestSchema>) {
  authorize(actor, "wallet.manage");
  const input = qrUploadRequestSchema.parse(raw);
  rateLimit(`manual-qr:${actor.userId}`, 30, 60 * 60_000);
  const ext = (QR_IMAGE_MIMES as Record<string, string>)[input.contentType];
  if (!ext) throw new UserMessageError("Use a PNG, JPG, or WebP image.");
  if (input.sizeBytes > QR_IMAGE_MAX_BYTES) throw new UserMessageError("The image is too large. Maximum is 2 MB.");
  const key = newStorageKey(qrKeyPrefix(input.wallet).replace(/\/$/, ""), ext);
  return { key, ...(await getStorage().createUploadUrl(key, input.contentType)) };
}

export const qrSaveSchema = z.object({
  wallet: z.enum(MANUAL_WALLETS),
  /** A freshly uploaded key, null to remove the QR (the method disappears for learners), or undefined to keep the image. */
  key: z.string().nullable().optional(),
  accountName: z.string().trim().max(80).optional(),
});

export async function saveManualQr(db: PrismaClient, actor: Actor, raw: z.input<typeof qrSaveSchema>) {
  authorize(actor, "wallet.manage");
  const input = qrSaveSchema.parse(raw);
  if (input.key) {
    if (!input.key.startsWith(qrKeyPrefix(input.wallet))) throw new UserMessageError("That file does not belong to this QR code.");
    if (!(await getStorage().exists(input.key))) throw new UserMessageError("Upload the image before saving it.");
  }
  const field = input.wallet === "GCASH" ? "gcash" : "maya";
  const previousKey = await db.$transaction(async (tx) => {
    const current = await getSetting(tx, "manualPayment");
    const before = current[field];
    const next = { ...current, [field]: { imageKey: input.key === undefined ? before.imageKey : input.key, accountName: input.accountName ?? before.accountName } };
    await settingRepository.upsert(tx, "manualPayment", next, actor.userId);
    await audit(tx, { actor, action: "MANUAL_PAYMENT_QR_SET", entityType: "Setting", entityId: "manualPayment", previousValue: current, newValue: next });
    return before.imageKey;
  });
  if (input.key !== undefined && previousKey && previousKey !== input.key) await getStorage().delete(previousKey).catch(() => undefined);
}

/** A short-lived signed link to a QR image, for any signed-in talent (who pays with it) and staff who work with payments. */
export async function manualQrImageUrl(db: PrismaClient, actor: Actor, wallet: ManualWallet): Promise<string> {
  if (actor.role !== "AGENT") authorize(actor, "course.payment.record");
  const { imageKey } = slot(await getSetting(db, "manualPayment"), wallet);
  if (!imageKey || !imageKey.startsWith(qrKeyPrefix(wallet))) throw new NotFoundError();
  return getStorage().createDownloadUrl(imageKey);
}
