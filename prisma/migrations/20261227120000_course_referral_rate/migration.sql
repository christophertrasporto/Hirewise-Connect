-- Optional referral rate per course, in basis points. NULL = the program's global rate. Additive.
ALTER TABLE "AcademyCourse" ADD COLUMN "referralRateBps" INTEGER;
ALTER TABLE "AcademyCourse" ADD CONSTRAINT "AcademyCourse_referralRateBps_check" CHECK ("referralRateBps" IS NULL OR ("referralRateBps" >= 0 AND "referralRateBps" <= 10000));
