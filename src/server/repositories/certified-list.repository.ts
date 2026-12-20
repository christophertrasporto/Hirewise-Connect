import type { Prisma } from "@prisma/client";
import type { Db } from "@/server/db/types";

/** Who may appear on the public list: not opted out, and a profile and account in good standing. */
function listedProfile(): Prisma.AgentProfileWhereInput {
  return {
    hideFromCertifiedList: false,
    deletedAt: null,
    archivedAt: null,
    suspendedAt: null,
    hiddenAt: null,
    status: { notIn: ["ARCHIVED", "HIDDEN", "SUSPENDED", "REJECTED"] },
    user: { status: "ACTIVE" },
  };
}

export const certifiedListRepository = {
  /** Approved, unexpired certifications of listed people. Selects only what the public view is built from. */
  currentCertifications(db: Db, now: Date) {
    return db.certification.findMany({
      where: { status: "APPROVED", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], agentProfile: listedProfile() },
      select: {
        agentProfileId: true,
        courseId: true,
        template: { select: { name: true, clientVisibleScores: true, skill: { select: { id: true, name: true } } } },
        assessment: { select: { status: true, examScore: true } },
        agentProfile: {
          select: {
            displayName: true,
            clientLabel: true,
            skills: { where: { verifiedAt: { not: null } }, select: { skillId: true } },
            enrollments: { where: { status: { not: "REVOKED" }, accessRevokedAt: null, completion: { isNot: null } }, select: { courseId: true, completion: { select: { examScore: true } } } },
          },
        },
      },
      orderBy: { issuedAt: "desc" },
    });
  },

  courseSkillTags(db: Db, courseIds: string[]) {
    return db.courseSkillTag.findMany({ where: { courseId: { in: courseIds } }, select: { courseId: true, skill: { select: { id: true, name: true } } } });
  },

  async isHidden(db: Db, agentProfileId: string) {
    const p = await db.agentProfile.findUnique({ where: { id: agentProfileId }, select: { hideFromCertifiedList: true } });
    return p?.hideFromCertifiedList ?? false;
  },

  setHidden(db: Db, agentProfileId: string, hidden: boolean) {
    return db.agentProfile.update({ where: { id: agentProfileId }, data: { hideFromCertifiedList: hidden }, select: { id: true } });
  },
};
