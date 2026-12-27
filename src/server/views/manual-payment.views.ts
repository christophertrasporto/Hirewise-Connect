import { isManualWallet, MANUAL_WALLET_LABEL } from "@/lib/manual-payment";
import type { ManualPaymentRecord } from "@/server/repositories/manual-payment.repository";

const walletLabel = (payload: unknown) => {
  const w = payload && typeof payload === "object" && "wallet" in payload ? payload.wallet : null;
  return isManualWallet(w) ? MANUAL_WALLET_LABEL[w] : "QR";
};

export type ManualPaymentStaffView = {
  id: string;
  reference: string;
  walletLabel: string;
  amountMinor: number;
  currency: string;
  status: "WAITING" | "APPROVED" | "NOT_APPROVED" | "CLOSED";
  reason: string | null;
  submittedAt: Date;
  decidedAt: Date | null;
  courseTitle: string;
  buyerName: string;
  buyerProfileId: string;
  /** The enrolment was paid, waived or made free some other way while this one waited: it can only be closed. */
  alreadySettled: boolean;
};

const STATUS = { PENDING: "WAITING", PAID: "APPROVED", FAILED: "NOT_APPROVED" } as const;

/** What staff see for one manual payment: the professional name only, never the buyer's email or phone. */
export function toManualPaymentStaffView(r: ManualPaymentRecord): ManualPaymentStaffView {
  const status = STATUS[r.status as keyof typeof STATUS] ?? "CLOSED";
  return {
    id: r.id,
    reference: r.providerPaymentId ?? "",
    walletLabel: walletLabel(r.lastPayload),
    amountMinor: r.amountMinor,
    currency: r.currency,
    status,
    reason: r.failureReason,
    submittedAt: r.createdAt,
    decidedAt: status === "WAITING" ? null : r.updatedAt,
    courseTitle: r.enrollment.course.title,
    buyerName: r.enrollment.agentProfile.displayName,
    buyerProfileId: r.enrollment.agentProfile.id,
    alreadySettled: status === "WAITING" && r.enrollment.paymentStatus !== "PENDING",
  };
}

export type ManualPaymentLearnerView = { reference: string; walletLabel: string; submittedAt: Date; reason: string | null };

export function toManualPaymentLearnerView(r: { providerPaymentId: string | null; lastPayload: unknown; createdAt: Date; failureReason: string | null }): ManualPaymentLearnerView {
  return { reference: r.providerPaymentId ?? "", walletLabel: walletLabel(r.lastPayload), submittedAt: r.createdAt, reason: r.failureReason };
}
