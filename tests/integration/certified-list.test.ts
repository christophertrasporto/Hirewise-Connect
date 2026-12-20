import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { testDb, resetDb } from "../setup/db";
import { listCertifiedAgents, certifiedListSetting, setCertifiedListVisibility } from "@/server/services/certified-list.service";
import { makeActor } from "@/server/auth/actor";
import { ForbiddenError } from "@/server/policies/authorize";
import { ROLE_NAMES, type RoleKey } from "@/server/policies/permissions";
import { collectKeys, FORBIDDEN_FOR_CLIENT } from "@/server/views/forbidden-keys";

const db = testDb();
const ids = { ana: "", anaUser: "", template: "", noScore: "" };

async function person(email: string, displayName: string, profile: Record<string, unknown> = {}) {
  const role = await db.role.findUniqueOrThrow({ where: { key: "AGENT" } });
  const u = await db.user.create({ data: { email, roleId: role.id } });
  const p = await db.agentProfile.create({ data: { userId: u.id, displayName, status: "APPROVED", ...profile } });
  return { userId: u.id, profileId: p.id };
}

const certify = (agentProfileId: string, templateId: string, over: Record<string, unknown> = {}) =>
  db.certification.create({ data: { agentProfileId, templateId, origin: "ADMIN_ISSUED", status: "APPROVED", approvedAt: new Date(), ...over } });

beforeAll(async () => {
  await resetDb(db);
  for (const key of Object.keys(ROLE_NAMES) as RoleKey[]) await db.role.create({ data: { key, name: ROLE_NAMES[key].name } });
  const coachRole = await db.role.findUniqueOrThrow({ where: { key: "COACH" } });
  const coach = await db.user.create({ data: { email: "coach@hirewise.example", roleId: coachRole.id } });
  const skill = await db.skill.create({ data: { name: "Cold Calling", slug: "cold-calling", hashtag: "#ColdCalling", category: "Sales" } });
  ids.template = (await db.certificationTemplate.create({ data: { name: "Certified Setter", skillId: skill.id } })).id;
  ids.noScore = (await db.certificationTemplate.create({ data: { name: "Certified Admin", clientVisibleScores: [] } })).id;

  const ana = await person("ana@talent.example", "Ana Marie Lim");
  ids.ana = ana.profileId;
  ids.anaUser = ana.userId;
  await db.agentSkill.create({ data: { agentProfileId: ana.profileId, skillId: skill.id, verifiedAt: new Date() } });
  const assessment = await db.assessment.create({ data: { agentProfileId: ana.profileId, coachUserId: coach.id, type: "EXAM", examScore: 92, status: "FINAL" } });
  await certify(ana.profileId, ids.template, { assessmentId: assessment.id });
  await certify(ana.profileId, ids.noScore, { assessmentId: assessment.id });

  // None of these may appear.
  const expired = await person("expired@talent.example", "Expired Person");
  await certify(expired.profileId, ids.template, { expiresAt: new Date(Date.now() - 86_400_000) });
  const revoked = await person("revoked@talent.example", "Revoked Person");
  await certify(revoked.profileId, ids.template, { status: "REVOKED" });
  const pending = await person("pending@talent.example", "Pending Person");
  await certify(pending.profileId, ids.template, { status: "PENDING_REVIEW" });
  const suspended = await person("suspended@talent.example", "Suspended Person", { status: "SUSPENDED", suspendedAt: new Date() });
  await certify(suspended.profileId, ids.template);
  await person("nocert@talent.example", "Nocert Person");
});

afterAll(async () => {
  await db.$disconnect();
});

const ana = () => makeActor("AGENT", { userId: ids.anaUser, agentProfileId: ids.ana });

describe("public certified agents list", () => {
  it("lists only current certifications of people in good standing, with a short name, verified skills, and one score", async () => {
    const list = await listCertifiedAgents(db);
    expect(list.map((a) => a.name)).toEqual(["Ana L."]);
    expect(list[0].certifications).toHaveLength(2);
    expect(list[0].certifications).toContainEqual({ name: "Certified Setter", skills: ["Cold Calling"], score: 92 });
    // This certification is set not to show exam scores.
    expect(list[0].certifications).toContainEqual({ name: "Certified Admin", skills: [], score: null });
  });

  it("carries no ids, full name, or private field", async () => {
    const list = await listCertifiedAgents(db);
    const keys = collectKeys(list);
    for (const k of FORBIDDEN_FOR_CLIENT) expect(keys).not.toContain(k);
    for (const k of ["id", "agentProfileId", "userId", "email", "displayName"]) expect(keys).not.toContain(k);
    expect(JSON.stringify(list)).not.toContain("Marie");
  });

  it("a person can hide themselves and come back", async () => {
    await setCertifiedListVisibility(db, ana(), true);
    expect(await certifiedListSetting(db, ana())).toEqual({ hidden: true });
    expect(await listCertifiedAgents(db)).toEqual([]);
    await setCertifiedListVisibility(db, ana(), false);
    expect((await listCertifiedAgents(db)).map((a) => a.name)).toEqual(["Ana L."]);
    expect(await db.auditLog.count({ where: { action: "CERTIFIED_LIST_VISIBILITY_CHANGED" } })).toBe(2);
  });

  it("only the agent may switch it", async () => {
    for (const role of ["CLIENT", "COACH", "SALES", "ADMIN"] as const) {
      await expect(setCertifiedListVisibility(db, makeActor(role, { userId: "x" }), true)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(certifiedListSetting(db, makeActor(role, { userId: "x" }))).rejects.toBeInstanceOf(ForbiddenError);
    }
  });
});
