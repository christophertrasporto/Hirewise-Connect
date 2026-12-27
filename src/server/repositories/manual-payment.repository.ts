import type { Prisma } from "@prisma/client";
import type { Db } from "@/server/db/types";
import { MANUAL_QR_PROVIDER } from "@/lib/manual-payment";

const include = {
  enrollment: { select: { id: true, courseId: true, agentProfileId: true, priceCents: true, currency: true, paymentStatus: true, course: { select: { id: true, title: true } }, agentProfile: { select: { id: true, displayName: true, userId: true, user: { select: { email: true } } } } } },
} satisfies Prisma.OnlinePaymentInclude;
export type ManualPaymentRecord = Prisma.OnlinePaymentGetPayload<{ include: typeof include }>;

/**
 * Manual QR payments are `OnlinePayment` rows with their own provider. `providerPaymentId` is the reference the learner
 * entered. `checkoutId` holds the same reference while the payment is waiting or approved, so the unique index on
 * (provider, checkoutId) refuses a second use of one reference; it is cleared when staff do not approve the payment.
 */
export const manualPaymentRepository = {
  /** Serialises submissions for one enrolment, so two tabs cannot both open a review. */
  async lockEnrollment(db: Db, enrollmentId: string) {
    await db.$queryRaw`SELECT "id" FROM "CourseEnrollment" WHERE "id" = ${enrollmentId} FOR UPDATE`;
  },
  create(db: Db, d: { enrollmentId: string; amountMinor: number; currency: string; reference: string; wallet: string }) {
    return db.onlinePayment.create({ data: { provider: MANUAL_QR_PROVIDER, enrollmentId: d.enrollmentId, amountMinor: d.amountMinor, currency: d.currency, status: "PENDING", checkoutId: d.reference, providerPaymentId: d.reference, lastPayload: { wallet: d.wallet } } });
  },
  findById(db: Db, id: string) {
    return db.onlinePayment.findFirst({ where: { id, provider: MANUAL_QR_PROVIDER }, include });
  },
  latestForEnrollment(db: Db, enrollmentId: string) {
    return db.onlinePayment.findFirst({ where: { provider: MANUAL_QR_PROVIDER, enrollmentId }, orderBy: { createdAt: "desc" } });
  },
  findWaiting(db: Db, enrollmentId: string) {
    return db.onlinePayment.findFirst({ where: { provider: MANUAL_QR_PROVIDER, enrollmentId, status: "PENDING" }, select: { id: true } });
  },
  /** Decides a waiting payment. Returns how many rows changed: 0 when someone else already decided it. */
  async decide(db: Db, id: string, d: { status: "PAID" } | { status: "FAILED" | "CANCELLED"; reason: string }) {
    const data = d.status === "PAID" ? { status: d.status, paidAt: new Date() } : { status: d.status, failureReason: d.reason, checkoutId: null };
    return (await db.onlinePayment.updateMany({ where: { id, provider: MANUAL_QR_PROVIDER, status: "PENDING" }, data })).count;
  },
  listWaiting(db: Db, take = 200) {
    return db.onlinePayment.findMany({ where: { provider: MANUAL_QR_PROVIDER, status: "PENDING" }, orderBy: { createdAt: "asc" }, take, include });
  },
  listDecided(db: Db, take = 50) {
    return db.onlinePayment.findMany({ where: { provider: MANUAL_QR_PROVIDER, status: { not: "PENDING" } }, orderBy: { updatedAt: "desc" }, take, include });
  },
};
