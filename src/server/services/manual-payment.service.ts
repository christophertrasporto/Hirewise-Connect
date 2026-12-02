import type { PrismaClient } from "@/server/db/types";
import type { Actor } from "@/server/auth/actor";
import { authorize, ForbiddenError, NotFoundError } from "@/server/policies/authorize";
import { UserMessageError } from "@/server/policies/user-message-error";
import { academyRepository } from "@/server/repositories/academy.repository";
import { manualPaymentRepository } from "@/server/repositories/manual-payment.repository";
import { audit } from "@/server/audit/audit";
import { publishEvent } from "@/server/events/outbox";
import { rateLimit } from "@/server/auth/rate-limit";
import { getStorage, newStorageKey } from "@/server/adapters/storage";
import { getSetting, setSetting } from "./setting.service";
import { settleEnrollmentPaymentTx } from "./academy.service";
import { toBuyerClaimView, toPaymentDetailsView, toStaffClaimView, type PaymentDetailsForBuyerView } from "@/server/views/manual-payment.views";
import { MANUAL_URL_TTL_SECONDS, PROOF_MAX_BYTES, PROOF_MIMES, QR_KEY_PREFIX, QR_MAX_BYTES, normalizeReference, paymentCodeFor, paymentDetailsProblem, paymentDetailsSchema, proofKeyPrefix, proofUploadSchema, submitSchema } from "@/lib/manual-payment";

/**
 * Paying Hirewise by GCash, QR code, or bank transfer. The buyer sends a reference number and/or a screenshot; that is only a
 * claim. Nothing unlocks until staff check the money arrived and approve, and an approval goes through the one shared
 * settlement (`settleEnrollmentPaymentTx`) exactly like a payment staff record themselves, so the coach wallet, the referral
 * commission, and the skills all follow. Staff functions need `course.payment.record`; the payment details need `settings.manage`.
 */

const STAFF_PERMISSION = "course.payment.record" as const;

async function ownPendingEnrollment(db: PrismaClient, actor: Actor, enrollmentId: string) {
  if (actor.role !== "AGENT" || !actor.agentProfileId) throw new ForbiddenError("Only talent pay for courses.");
  const e = await academyRepository.findEnrollmentById(db, enrollmentId);
  if (!e || e.agentProfileId !== actor.agentProfileId) throw new NotFoundError();
  return e;
}

// ---------------------------------------------------------------------------
// Payment details (Admin)
// ---------------------------------------------------------------------------

export async function getPaymentDetailsForAdmin(db: PrismaClient, actor: Actor) {
  authorize(actor, "settings.manage");
  const s = await getSetting(db, "manualPayments");
  return { ...toPaymentDetailsView(s), qrUrl: s.qrKey ? await getStorage().createDownloadUrl(s.qrKey, MANUAL_URL_TTL_SECONDS) : null };
}

export async function createQrUploadUrl(db: PrismaClient, actor: Actor, raw: unknown) {
  authorize(actor, "settings.manage");
  const input = proofUploadSchema.parse(raw);
  rateLimit(`payment-qr:${actor.userId}`, 30, 60 * 60_000);
  const ext = (PROOF_MIMES as Record<string, string>)[input.contentType];
  if (!ext) throw new UserMessageError("Use a PNG, JPG, or WebP image.");
  if (input.sizeBytes > QR_MAX_BYTES) throw new UserMessageError(`The image is too large. Maximum is ${Math.round(QR_MAX_BYTES / 1024 / 1024)} MB.`);
  const key = newStorageKey(QR_KEY_PREFIX.replace(/\/$/, ""), ext);
  return { key, ...(await getStorage().createUploadUrl(key, input.contentType)) };
}

/** `qrKey`: undefined keeps the current QR image, null removes it, a key from `createQrUploadUrl` replaces it. */
export async function savePaymentDetails(db: PrismaClient, actor: Actor, raw: unknown, qrKey?: string | null) {
  authorize(actor, "settings.manage");
  const input = paymentDetailsSchema.parse(raw);
  const current = await getSetting(db, "manualPayments");
  let nextQr = current.qrKey;
  if (qrKey === null) nextQr = null;
  else if (typeof qrKey === "string") {
    if (!qrKey.startsWith(QR_KEY_PREFIX)) throw new UserMessageError("That file is not a payment QR image.");
    if (!(await getStorage().exists(qrKey))) throw new UserMessageError("Upload the QR image before saving it.");
    nextQr = qrKey;
  }
  const next = { enabled: input.enabled, gcashName: input.gcashName, gcashNumber: input.gcashNumber, qrKey: nextQr, bankDetails: input.bankDetails, instructions: input.instructions };
  if (next.enabled) {
    const problem = paymentDetailsProblem(next);
    if (problem) throw new UserMessageError(problem);
  }
  await setSetting(db, actor, "manualPayments", next);
  if (current.qrKey && current.qrKey !== nextQr) await getStorage().delete(current.qrKey).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// The buyer
// ---------------------------------------------------------------------------

/**
 * What the course page shows a buyer whose payment is pending: where to send the money, the code to write in the message,
 * and the state of their claim. Null when manual payments are off, or the enrolment is not waiting for payment.
 */
export async function getManualPaymentPanel(db: PrismaClient, actor: Actor, enrollmentId: string) {
  const e = await ownPendingEnrollment(db, actor, enrollmentId);
  if (e.paymentStatus !== "PENDING") return null;
  const s = await getSetting(db, "manualPayments");
  if (!s.enabled) return null;
  const details: PaymentDetailsForBuyerView = { enabled: true, gcashName: s.gcashName, gcashNumber: s.gcashNumber, bankDetails: s.bankDetails, instructions: s.instructions, qrUrl: s.qrKey ? await getStorage().createDownloadUrl(s.qrKey, MANUAL_URL_TTL_SECONDS) : null };
  const claim = await manualPaymentRepository.latestForEnrollment(db, e.id);
  return { enrollmentId: e.id, code: paymentCodeFor(e.id), details, claim: claim ? toBuyerClaimView(claim) : null };
}

/** Step 1 of sending a screenshot: a one-time upload link for the buyer's own pending enrolment. */
export async function createProofUploadUrl(db: PrismaClient, actor: Actor, enrollmentId: string, raw: unknown) {
  const e = await ownPendingEnrollment(db, actor, enrollmentId);
  if (e.paymentStatus !== "PENDING") throw new UserMessageError("This course does not need a payment.");
  const input = proofUploadSchema.parse(raw);
  rateLimit(`manual-proof:${actor.userId}`, 20, 60 * 60_000);
  const ext = (PROOF_MIMES as Record<string, string>)[input.contentType];
  if (!ext) throw new UserMessageError("Use a PNG, JPG, or WebP screenshot.");
  if (input.sizeBytes > PROOF_MAX_BYTES) throw new UserMessageError(`The screenshot is too large. Maximum is ${Math.round(PROOF_MAX_BYTES / 1024 / 1024)} MB.`);
  const key = newStorageKey(proofKeyPrefix(e.id).replace(/\/$/, ""), ext);
  return { key, ...(await getStorage().createUploadUrl(key, input.contentType)) };
}

/** Step 2 (or the only step, for a reference number): the claim "I paid". It needs a reference number, a screenshot, or both. */
export async function submitManualPayment(db: PrismaClient, actor: Actor, enrollmentId: string, raw: unknown) {
  const e = await ownPendingEnrollment(db, actor, enrollmentId);
  const settings = await getSetting(db, "manualPayments");
  if (!settings.enabled) throw new UserMessageError("Paying by GCash or bank transfer is not available right now.");
  if (e.paymentStatus !== "PENDING") throw new UserMessageError("This course does not need a payment.");
  const input = submitSchema.parse(raw);
  rateLimit(`manual-submit:${actor.userId}`, 10, 60 * 60_000);
  const reference = normalizeReference(input.reference);
  const proofKey = input.proofKey?.trim() || null;
  if (proofKey) {
    if (!proofKey.startsWith(proofKeyPrefix(e.id))) throw new UserMessageError("That screenshot does not belong to this payment. Upload it again.");
    if (!(await getStorage().exists(proofKey))) throw new UserMessageError("Upload the screenshot before sending it.");
  }
  if (await manualPaymentRepository.openForEnrollment(db, e.id)) throw new UserMessageError("You already sent a payment for this course. Hirewise is checking it.");
  if (reference && (await manualPaymentRepository.liveByReference(db, reference))) throw new UserMessageError("That reference number was already used for another payment. Check the number, or contact Hirewise if it is correct.");
  const claim = await db.$transaction(async (tx) => {
    const row = await manualPaymentRepository.create(tx, { enrollmentId: e.id, reference, proofKey, paymentCode: paymentCodeFor(e.id), amountMinor: e.priceCents, currency: e.currency });
    await audit(tx, { actor, action: "MANUAL_PAYMENT_SUBMITTED", entityType: "ManualPayment", entityId: row.id, newValue: { enrollmentId: e.id, amountMinor: e.priceCents, currency: e.currency, hasReference: !!reference, hasProof: !!proofKey } });
    await publishEvent(tx, "MANUAL_PAYMENT_SUBMITTED", { manualPaymentId: row.id, enrollmentId: e.id, courseTitle: e.course.title, buyerName: e.agentProfile.displayName });
    return row;
  });
  return toBuyerClaimView(claim);
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export async function listManualPayments(db: PrismaClient, actor: Actor, status?: "SUBMITTED" | "APPROVED" | "REJECTED") {
  authorize(actor, STAFF_PERMISSION);
  return (await manualPaymentRepository.listForStaff(db, status)).map(toStaffClaimView);
}

export async function countManualPaymentsToReview(db: PrismaClient, actor: Actor) {
  authorize(actor, STAFF_PERMISSION);
  return manualPaymentRepository.countByStatus(db, "SUBMITTED");
}

/** A short-lived link to the buyer's screenshot, for staff only. */
export async function manualPaymentProofUrl(db: PrismaClient, actor: Actor, id: string) {
  authorize(actor, STAFF_PERMISSION);
  const row = await manualPaymentRepository.findById(db, id);
  if (!row || !row.proofKey) throw new NotFoundError();
  return getStorage().createDownloadUrl(row.proofKey, MANUAL_URL_TTL_SECONDS);
}

/** The money arrived: the claim is approved and the enrolment is settled as paid, once, through the shared settlement. */
export async function approveManualPayment(db: PrismaClient, actor: Actor, id: string) {
  authorize(actor, STAFF_PERMISSION);
  const row = await manualPaymentRepository.findById(db, id);
  if (!row) throw new NotFoundError();
  if (row.status !== "SUBMITTED") throw new UserMessageError("This payment was already decided.");
  await db.$transaction(async (tx) => {
    if ((await manualPaymentRepository.decide(tx, row.id, { status: "APPROVED", reviewedById: actor.userId, rejectReason: null })) !== 1) throw new UserMessageError("This payment was already decided.");
    const e = await academyRepository.findEnrollmentById(tx, row.enrollmentId);
    if (!e) throw new NotFoundError();
    if (e.paymentStatus !== "PENDING") throw new UserMessageError("This course is no longer waiting for payment (it was paid another way or refunded). Reject this claim.");
    if (e.priceCents !== row.amountMinor || e.currency !== row.currency) throw new UserMessageError("The course price changed after this was sent. Reject it and ask the buyer to pay the new amount.");
    await settleEnrollmentPaymentTx(tx, actor, e, { paidCents: e.priceCents, reference: row.reference ?? row.paymentCode, waived: false, recordedById: actor.userId, channel: "STAFF" });
    await audit(tx, { actor, action: "MANUAL_PAYMENT_APPROVED", entityType: "ManualPayment", entityId: row.id, newValue: { enrollmentId: e.id, amountMinor: e.priceCents, currency: e.currency, reference: row.reference } });
  });
}

/** The money did not arrive, or it does not match: the buyer is told why and can send it again. */
export async function rejectManualPayment(db: PrismaClient, actor: Actor, id: string, rawReason: string) {
  authorize(actor, STAFF_PERMISSION);
  const reason = rawReason.trim();
  if (reason.length < 3) throw new UserMessageError("Say why, so the buyer knows what to fix.");
  if (reason.length > 300) throw new UserMessageError("Keep the reason under 300 characters.");
  const row = await manualPaymentRepository.findById(db, id);
  if (!row) throw new NotFoundError();
  if (row.status !== "SUBMITTED") throw new UserMessageError("This payment was already decided.");
  const e = await academyRepository.findEnrollmentById(db, row.enrollmentId);
  await db.$transaction(async (tx) => {
    if ((await manualPaymentRepository.decide(tx, row.id, { status: "REJECTED", reviewedById: actor.userId, rejectReason: reason })) !== 1) throw new UserMessageError("This payment was already decided.");
    await audit(tx, { actor, action: "MANUAL_PAYMENT_REJECTED", entityType: "ManualPayment", entityId: row.id, newValue: { enrollmentId: row.enrollmentId }, reason });
    if (e) await publishEvent(tx, "MANUAL_PAYMENT_REJECTED", { manualPaymentId: row.id, enrollmentId: row.enrollmentId, courseTitle: row.enrollment.course.title, agentUserId: e.agentProfile.userId, reason });
  });
}
