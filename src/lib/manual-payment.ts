import { COVER_MIMES } from "@/lib/course-cover";

/**
 * Manual QR payments: the learner scans Hirewise's GCash or Maya QR, pays, and enters the reference number; staff
 * check the account and approve. Pure helpers shared by the service, the learner's form, and the staff screens.
 */

/** The `OnlinePayment.provider` of a manual QR payment. PENDING = waiting for staff, PAID = approved, FAILED = not approved. */
export const MANUAL_QR_PROVIDER = "MANUAL_QR";
export const MANUAL_PAYMENT_CURRENCY = "PHP";

export const MANUAL_WALLETS = ["GCASH", "MAYA"] as const;
export type ManualWallet = (typeof MANUAL_WALLETS)[number];
export const MANUAL_WALLET_LABEL: Record<ManualWallet, string> = { GCASH: "GCash", MAYA: "Maya" };

export const isManualWallet = (v: unknown): v is ManualWallet => MANUAL_WALLETS.includes(v as ManualWallet);

export const MANUAL_PAYMENT_NOTICE = "Enter the reference number once you've sent the payment. The admin will approve it once the payment is received. This normally takes 12 to 24 hours, up to 72 hours.";

/** The reference as compared and stored: no spaces or dashes, upper case. "" when it cannot be a payment reference. */
export function normalizeReference(raw: string): string {
  const s = raw.toUpperCase().replace(/[\s-]/g, "");
  return /^[A-Z0-9]{6,40}$/.test(s) && /\d/.test(s) ? s : "";
}

export const QR_IMAGE_MIMES = COVER_MIMES;
export const QR_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const qrKeyPrefix = (wallet: ManualWallet) => `manual-payment/${wallet.toLowerCase()}/`;

/** Where a wallet's QR image is shown from. `version` changes with the image, so a replaced QR is never served from cache. */
export const qrImagePath = (wallet: ManualWallet, version: string) => `/api/payments/manual-qr/${wallet.toLowerCase()}?v=${version}`;
