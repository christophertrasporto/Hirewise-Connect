-- Certified agents are listed on the public /certified-agents page unless they switch this on. Additive.
ALTER TABLE "AgentProfile" ADD COLUMN "hideFromCertifiedList" BOOLEAN NOT NULL DEFAULT false;
