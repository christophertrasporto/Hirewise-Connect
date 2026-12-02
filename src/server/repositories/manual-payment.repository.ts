import type { ManualPaymentStatus } from "@prisma/client";
import type { Db } from "@/server/db/types";

const staffInclude = {
  enrollment: {
    select: {
      id: true,
      priceCents: true,
      currency: true,
      paymentStatus: true,
      course: { select: { id: true, title: true } },
      agentProfile: { select: { id: true, displayName: true } },
    },
  },
} as const;

export const manualPaymentRepository = {
  create(db: Db, d: { enrollmentId: string; reference: string | null; proofKey: string | null; paymentCode: string; amountMinor: number; currency: string }) {
    return db.manualPayment.create({ data: d });
  },
  findById(db: Db, id: string) {
    return db.manualPayment.findUnique({ where: { id }, include: staffInclude });
  },
  /** A live claim (anything not rejected) already using this reference number. */
  liveByReference(db: Db, reference: string) {
    return db.manualPayment.findFirst({ where: { reference, status: { not: "REJECTED" } }, select: { id: true, enrollmentId: true } });
  },
  openForEnrollment(db: Db, enrollmentId: string) {
    return db.manualPayment.findFirst({ where: { enrollmentId, status: "SUBMITTED" }, select: { id: true } });
  },
  /** What the buyer sees: their latest claim on this enrolment. */
  latestForEnrollment(db: Db, enrollmentId: string) {
    return db.manualPayment.findFirst({ where: { enrollmentId }, orderBy: { submittedAt: "desc" } });
  },
  listForStaff(db: Db, status: ManualPaymentStatus | undefined, take = 100) {
    return db.manualPayment.findMany({ where: status ? { status } : {}, include: staffInclude, orderBy: { submittedAt: status === "SUBMITTED" ? "asc" : "desc" }, take });
  },
  countByStatus(db: Db, status: ManualPaymentStatus) {
    return db.manualPayment.count({ where: { status } });
  },
  /** Moves a claim out of SUBMITTED exactly once. Returns how many rows changed (0 when someone else decided it first). */
  async decide(db: Db, id: string, d: { status: "APPROVED" | "REJECTED"; reviewedById: string; rejectReason: string | null }) {
    const r = await db.manualPayment.updateMany({ where: { id, status: "SUBMITTED" }, data: { status: d.status, reviewedById: d.reviewedById, reviewedAt: new Date(), rejectReason: d.rejectReason } });
    return r.count;
  },
};
