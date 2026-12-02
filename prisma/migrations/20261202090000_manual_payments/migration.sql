-- Manual (GCash, QR, bank) course payments: a buyer submits a reference number and/or a screenshot; staff approve or reject.
-- Additive only: one enum, one table, indexes, and a foreign key. Nothing existing changes.

CREATE TYPE "ManualPaymentStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

CREATE TABLE "ManualPayment" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "reference" TEXT,
    "proofKey" TEXT,
    "paymentCode" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "ManualPaymentStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectReason" TEXT,

    CONSTRAINT "ManualPayment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ManualPayment_status_submittedAt_idx" ON "ManualPayment"("status", "submittedAt");
CREATE INDEX "ManualPayment_enrollmentId_status_idx" ON "ManualPayment"("enrollmentId", "status");

ALTER TABLE "ManualPayment" ADD CONSTRAINT "ManualPayment_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "CourseEnrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A reference number can back only one live claim (a rejected one frees it), and an enrolment has one claim under review at a time.
CREATE UNIQUE INDEX IF NOT EXISTS "ManualPayment_reference_live_unique"
  ON "ManualPayment" ("reference")
  WHERE "reference" IS NOT NULL AND "status" <> 'REJECTED';
CREATE UNIQUE INDEX IF NOT EXISTS "ManualPayment_one_submitted_per_enrollment"
  ON "ManualPayment" ("enrollmentId")
  WHERE "status" = 'SUBMITTED';
