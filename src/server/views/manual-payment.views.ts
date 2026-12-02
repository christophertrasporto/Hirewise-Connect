type ManualPaymentStatus = "SUBMITTED" | "APPROVED" | "REJECTED";

/**
 * Allow-list views for manual (GCash, QR, bank) payments. The buyer sees their own claim and the payment details; staff see
 * the claim with the buyer's professional name. No storage key, email, phone, or other buyer detail leaves the service.
 */
export type PaymentDetailsView = { enabled: boolean; gcashName: string; gcashNumber: string; bankDetails: string; instructions: string; hasQr: boolean };
export type PaymentDetailsForBuyerView = Omit<PaymentDetailsView, "hasQr"> & { qrUrl: string | null };

export function toPaymentDetailsView(s: { enabled: boolean; gcashName: string; gcashNumber: string; qrKey: string | null; bankDetails: string; instructions: string }): PaymentDetailsView {
  return { enabled: s.enabled, gcashName: s.gcashName, gcashNumber: s.gcashNumber, bankDetails: s.bankDetails, instructions: s.instructions, hasQr: !!s.qrKey };
}

type ClaimRecord = { id: string; status: ManualPaymentStatus; reference: string | null; proofKey: string | null; paymentCode: string; amountMinor: number; currency: string; submittedAt: Date; reviewedAt: Date | null; rejectReason: string | null };

export type BuyerClaimView = { id: string; status: ManualPaymentStatus; reference: string | null; hasProof: boolean; submittedAt: Date; rejectReason: string | null };

export function toBuyerClaimView(r: ClaimRecord): BuyerClaimView {
  return { id: r.id, status: r.status, reference: r.reference, hasProof: !!r.proofKey, submittedAt: r.submittedAt, rejectReason: r.status === "REJECTED" ? r.rejectReason : null };
}

type StaffRecord = ClaimRecord & {
  enrollment: { id: string; priceCents: number; currency: string; paymentStatus: string; course: { id: string; title: string }; agentProfile: { id: string; displayName: string } };
};

export type StaffClaimView = {
  id: string;
  status: ManualPaymentStatus;
  buyerName: string;
  buyerProfileId: string;
  courseId: string;
  courseTitle: string;
  amountMinor: number;
  currency: string;
  paymentCode: string;
  reference: string | null;
  hasProof: boolean;
  submittedAt: Date;
  reviewedAt: Date | null;
  rejectReason: string | null;
  /** False when the enrolment was paid another way, or its price changed, since the claim was made: approving would be wrong. */
  canApprove: boolean;
  approveBlockedReason: string | null;
};

export function toStaffClaimView(r: StaffRecord): StaffClaimView {
  const pending = r.enrollment.paymentStatus === "PENDING";
  const sameAmount = r.enrollment.priceCents === r.amountMinor && r.enrollment.currency === r.currency;
  const blocked = r.status !== "SUBMITTED" ? null : !pending ? "This course is no longer waiting for payment (it was paid another way or refunded). Reject this claim." : !sameAmount ? "The course price changed after this was sent. Reject it and ask the buyer to pay the new amount." : null;
  return {
    id: r.id,
    status: r.status,
    buyerName: r.enrollment.agentProfile.displayName,
    buyerProfileId: r.enrollment.agentProfile.id,
    courseId: r.enrollment.course.id,
    courseTitle: r.enrollment.course.title,
    amountMinor: r.amountMinor,
    currency: r.currency,
    paymentCode: r.paymentCode,
    reference: r.reference,
    hasProof: !!r.proofKey,
    submittedAt: r.submittedAt,
    reviewedAt: r.reviewedAt,
    rejectReason: r.rejectReason,
    canApprove: r.status === "SUBMITTED" && blocked === null,
    approveBlockedReason: blocked,
  };
}
