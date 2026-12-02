import { z } from "zod";

/**
 * Manual (GCash, QR, bank) course payments, the rules that do not touch the database: the payment code a buyer writes in
 * their payment message, how a reference number is cleaned, what proof is needed, and the screenshot limits.
 */

/** A screenshot of the payment. Images only; it is kept private and only staff can open it. */
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
export const PROOF_MIMES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
export type ProofMime = keyof typeof PROOF_MIMES;
export function proofKeyPrefix(enrollmentId: string) {
  return `manual-payments/${enrollmentId}/`;
}

/** The Admin's QR image for the payment details page. */
export const QR_MAX_BYTES = 2 * 1024 * 1024;
export const QR_KEY_PREFIX = "payment-details/";
/** Private links to the proof and the QR are short lived. */
export const MANUAL_URL_TTL_SECONDS = 5 * 60;

export const PAYMENT_STATUS_LABEL: Record<"SUBMITTED" | "APPROVED" | "REJECTED", string> = { SUBMITTED: "Under review", APPROVED: "Approved", REJECTED: "Rejected" };

/** "HW-7K2Q9X": the last six letters and digits of the enrolment id, upper case. It is shown, never secret, and never decides anything. */
export function paymentCodeFor(enrollmentId: string): string {
  const tail = enrollmentId.replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase();
  return `HW-${tail}`;
}

/** Upper case, no spaces or dashes, letters and digits only, 6 to 30 characters; null when it cannot be a reference number. */
export function normalizeReference(raw: string | null | undefined): string | null {
  const v = (raw ?? "").replace(/[\s-]+/g, "").toUpperCase();
  if (!v) return null;
  return /^[A-Z0-9]{6,30}$/.test(v) ? v : null;
}

export const submitSchema = z
  .object({
    reference: z.string().trim().max(60).optional().or(z.literal("")),
    proofKey: z.string().trim().max(300).optional().or(z.literal("")),
  })
  .superRefine((v, ctx) => {
    const ref = v.reference?.trim() ?? "";
    if (ref && !normalizeReference(ref)) ctx.addIssue({ code: "custom", path: ["reference"], message: "Enter the reference number exactly as shown in your payment receipt (6 to 30 letters and numbers)." });
    if (!ref && !v.proofKey) ctx.addIssue({ code: "custom", path: ["reference"], message: "Send the reference number from your payment, a screenshot of it, or both." });
  });
export type SubmitInput = z.input<typeof submitSchema>;

export const proofUploadSchema = z.object({ contentType: z.string().min(1).max(100), sizeBytes: z.coerce.number().int().positive() });

export const paymentDetailsSchema = z.object({
  enabled: z.coerce.boolean(),
  gcashName: z.string().trim().max(120).default(""),
  gcashNumber: z.string().trim().max(40).default(""),
  bankDetails: z.string().trim().max(1000).default(""),
  instructions: z.string().trim().max(1000).default(""),
});
export type PaymentDetailsInput = z.input<typeof paymentDetailsSchema>;

/** A payment page needs at least one way to pay before it can be switched on. */
export function paymentDetailsProblem(d: { gcashNumber: string; qrKey: string | null; bankDetails: string }): string | null {
  return d.gcashNumber || d.qrKey || d.bankDetails ? null : "Add a GCash number, a QR image, or bank details before turning this on.";
}
