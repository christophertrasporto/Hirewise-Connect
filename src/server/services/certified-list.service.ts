import type { PrismaClient } from "@/server/db/types";
import type { Actor } from "@/server/auth/actor";
import { ForbiddenError } from "@/server/policies/authorize";
import { certifiedListRepository } from "@/server/repositories/certified-list.repository";
import { audit } from "@/server/audit/audit";
import { toCertifiedAgentView, type CertifiedAgentView } from "@/server/views/certified-list.views";

/**
 * The public list of certified agents (/certified-agents). Every certified person is listed unless they switch
 * themselves off. Public, so it takes no actor and returns only the allow-list view.
 */
export async function listCertifiedAgents(db: PrismaClient): Promise<CertifiedAgentView[]> {
  const rows = await certifiedListRepository.currentCertifications(db, new Date());
  const tags = await certifiedListRepository.courseSkillTags(db, [...new Set(rows.flatMap((r) => (r.courseId ? [r.courseId] : [])))]);
  const tagsByCourse = new Map<string, Array<{ id: string; name: string }>>();
  for (const t of tags) tagsByCourse.set(t.courseId, [...(tagsByCourse.get(t.courseId) ?? []), t.skill]);

  const people = new Map<string, { person: (typeof rows)[number]["agentProfile"]; certifications: CertifiedAgentView["certifications"] }>();
  for (const r of rows) {
    // Only skills this person has actually verified count as certified.
    const verified = new Set(r.agentProfile.skills.map((s) => s.skillId));
    const candidates = [...(r.template.skill ? [r.template.skill] : []), ...(r.courseId ? (tagsByCourse.get(r.courseId) ?? []) : [])];
    const skills = [...new Set(candidates.filter((s) => verified.has(s.id)).map((s) => s.name))].sort();
    // One score: the coach's final assessment, else the course completion. Hidden when the certification hides exam scores.
    const assessed = r.assessment?.status === "FINAL" ? r.assessment.examScore : null;
    const completed = r.agentProfile.enrollments.find((e) => e.courseId === r.courseId)?.completion?.examScore ?? null;
    const score = r.template.clientVisibleScores.includes("examScore") ? (assessed ?? completed) : null;
    const entry = people.get(r.agentProfileId) ?? { person: r.agentProfile, certifications: [] };
    entry.certifications.push({ name: r.template.name, skills, score });
    people.set(r.agentProfileId, entry);
  }
  return [...people.values()].map((p) => toCertifiedAgentView(p.person, p.certifications)).sort((a, b) => a.name.localeCompare(b.name));
}

function ownProfileId(actor: Actor): string {
  if (actor.role !== "AGENT" || !actor.agentProfileId) throw new ForbiddenError("Only agents choose whether they are listed");
  return actor.agentProfileId;
}

export async function certifiedListSetting(db: PrismaClient, actor: Actor): Promise<{ hidden: boolean }> {
  return { hidden: await certifiedListRepository.isHidden(db, ownProfileId(actor)) };
}

export async function setCertifiedListVisibility(db: PrismaClient, actor: Actor, hidden: boolean) {
  const profileId = ownProfileId(actor);
  await db.$transaction(async (tx) => {
    const before = await certifiedListRepository.isHidden(tx, profileId);
    if (before === hidden) return;
    await certifiedListRepository.setHidden(tx, profileId, hidden);
    await audit(tx, { actor, action: "CERTIFIED_LIST_VISIBILITY_CHANGED", entityType: "AgentProfile", entityId: profileId, previousValue: { hidden: before }, newValue: { hidden } });
  });
}
