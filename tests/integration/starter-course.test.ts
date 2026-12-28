import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { testDb, resetDb } from "../setup/db";
import { catalogForAgent, enrol, getEnrollmentForAgent } from "@/server/services/academy.service";
import { saveQuestion, startAttempt, attemptForLearner, submitAttempt } from "@/server/services/quiz.service";
import { redeemAccessCode } from "@/server/services/access-code.service";
import { coursesLockedFor, onboardingFor } from "@/server/services/onboarding.service";
import { getStarterCourseConfig, starterCourseAdminView, updateStarterCourse } from "@/server/services/starter-course.service";
import { makeActor } from "@/server/auth/actor";
import { ForbiddenError } from "@/server/policies/authorize";
import { UserMessageError } from "@/server/policies/user-message-error";
import { ROLE_NAMES, type RoleKey } from "@/server/policies/permissions";
import { WRITTEN_ANSWER_MIN_CHARS } from "@/lib/written-answer";

const db = testDb();
const ids = { admin: "admin_sc", coach: "coach_sc", starter: "", starterLesson: "", other: "", paid: "", empty: "" };
const people: Record<"current" | "newcomer", { user: string; profile: string }> = { current: { user: "", profile: "" }, newcomer: { user: "", profile: "" } };

const admin = () => makeActor("ADMIN", { userId: ids.admin });
const agent = (who: keyof typeof people) => makeActor("AGENT", { userId: people[who].user, agentProfileId: people[who].profile });

async function signUp(who: keyof typeof people, createdAt: Date) {
  const role = await db.role.findUniqueOrThrow({ where: { key: "AGENT" } });
  const u = await db.user.create({ data: { email: `${who}@t.example`, roleId: role.id, emailVerifiedAt: new Date(), createdAt } });
  const p = await db.agentProfile.create({ data: { userId: u.id, displayName: who, headline: "H", primaryRole: "VA", status: "APPROVED", availabilityStatus: "AVAILABLE", timezone: "Asia/Manila", submittedAt: new Date() } });
  people[who] = { user: u.id, profile: p.id };
}

async function course(code: string, priceCents = 0) {
  const c = await db.academyCourse.create({ data: { code, slug: code, title: `Course ${code}`, category: "Sales", description: "A course description long enough to satisfy validation rules.", ownerCoachUserId: ids.coach, status: "PUBLISHED", publishedAt: new Date(), priceCents, currency: "PHP", coaches: { create: { coachUserId: ids.coach } }, modules: { create: { title: "Module", order: 1, status: "PUBLISHED", lessons: { create: { title: "Lesson", order: 1, contentType: "QUIZ", status: "PUBLISHED", isRequired: true, passingScore: 100 } } } } }, include: { modules: { include: { lessons: true } } } });
  return { id: c.id, lesson: c.modules[0].lessons[0].id };
}

beforeAll(async () => {
  await resetDb(db);
  for (const key of Object.keys(ROLE_NAMES) as RoleKey[]) await db.role.create({ data: { key, name: ROLE_NAMES[key].name } });
  const role = async (k: RoleKey) => (await db.role.findUniqueOrThrow({ where: { key: k } })).id;
  await db.user.create({ data: { id: ids.admin, email: "admin@hirewise.example", roleId: await role("ADMIN") } });
  await db.user.create({ data: { id: ids.coach, email: "coach@hirewise.example", roleId: await role("COACH") } });
  const starter = await course("starter");
  ids.starter = starter.id;
  ids.starterLesson = starter.lesson;
  ids.other = (await course("other")).id;
  ids.paid = (await course("paid", 49900)).id;
  ids.empty = (await course("no-questions")).id;
  for (const prompt of ["WHO do you represent?", "WHAT is in it for them?", "HOW do they qualify?", "WHY act now?"]) await saveQuestion(db, admin(), ids.starter, ids.starterLesson, { type: "SHORT_ANSWER", prompt });
  await signUp("current", new Date(Date.now() - 60 * 60_000));
});

afterAll(async () => {
  await db.$disconnect();
});

describe("choosing the starter course", () => {
  it("is off by default and only course managers may change or see it", async () => {
    expect(await getStarterCourseConfig(db)).toEqual({ courseId: null, lockOthers: false, effectiveFrom: null });
    for (const key of ["COACH", "SALES", "CLIENT", "AGENT"] as RoleKey[]) {
      const actor = makeActor(key, { userId: ids.coach });
      await expect(updateStarterCourse(db, actor, { courseId: ids.starter, lockOthers: true })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(starterCourseAdminView(db, actor)).rejects.toBeInstanceOf(ForbiddenError);
    }
  });

  it("must be published, free, and ask for written answers", async () => {
    await expect(updateStarterCourse(db, admin(), { courseId: "", lockOthers: true })).rejects.toThrow(/Pick the starter course/);
    await expect(updateStarterCourse(db, admin(), { courseId: ids.paid, lockOthers: true })).rejects.toThrow(/published, free/);
    await expect(updateStarterCourse(db, admin(), { courseId: "missing", lockOthers: true })).rejects.toThrow(/published, free/);
    await expect(updateStarterCourse(db, admin(), { courseId: ids.empty, lockOthers: true })).rejects.toThrow(/short answer/);
    expect((await starterCourseAdminView(db, admin())).options.map((o) => o.id)).not.toContain(ids.paid);
  });

  it("chosen without the lock, it holds nobody back; the cut-off is set when the lock goes on and kept on later saves", async () => {
    expect((await updateStarterCourse(db, admin(), { courseId: ids.starter, lockOthers: false })).effectiveFrom).toBeNull();
    const on = await updateStarterCourse(db, admin(), { courseId: ids.starter, lockOthers: true });
    expect(on.effectiveFrom).toBeTruthy();
    expect((await updateStarterCourse(db, admin(), { courseId: ids.starter, lockOthers: true })).effectiveFrom).toBe(on.effectiveFrom);
    expect(await db.auditLog.count({ where: { action: "ONBOARDING_SETTINGS_CHANGED", entityId: "starterCourse" } })).toBe(3);
  });
});

describe("who is held back", () => {
  it("current learners keep every course", async () => {
    expect((await coursesLockedFor(db, agent("current"))).locked).toBe(false);
    expect((await catalogForAgent(db, agent("current"))).some((c) => c.locked)).toBe(false);
    expect((await onboardingFor(db, agent("current"))).steps.map((s) => s.key)).toEqual(["email", "profile", "courses"]);
    await enrol(db, agent("current"), ids.other);
    expect((await getEnrollmentForAgent(db, agent("current"), ids.other)).enrollment).toBeTruthy();
  });

  it("new talent see only the starter course open, on every way in", async () => {
    await signUp("newcomer", new Date());
    const me = agent("newcomer");
    const catalog = await catalogForAgent(db, me);
    expect(catalog.filter((c) => !c.locked).map((c) => c.id)).toEqual([ids.starter]);
    expect(catalog.find((c) => c.id === ids.other)?.lockHref).toBe(`/courses/${ids.starter}`);
    const detail = await getEnrollmentForAgent(db, me, ids.other);
    expect(detail.locked).toMatchObject({ kind: "ONBOARDING", href: `/courses/${ids.starter}` });
    expect((await getEnrollmentForAgent(db, me, ids.starter)).locked).toBeNull();
    await expect(enrol(db, me, ids.other)).rejects.toBeInstanceOf(UserMessageError);
    await expect(enrol(db, me, ids.paid)).rejects.toThrow(/write your answers/);
    const view = await onboardingFor(db, me);
    expect(view.steps.map((s) => [s.key, s.done])).toEqual([["email", true], ["profile", true], ["starter", false], ["courses", false]]);
    expect(view.coursesLocked).toBe(true);
  });

  it("an access code does not go around the lock and is not used up", async () => {
    await db.accessCode.create({ data: { code: "HW-STAR-TER2", courseId: ids.paid, status: "UNUSED", expiresAt: new Date(Date.now() + 86_400_000), createdById: ids.admin, paymentReference: "REF" } });
    await expect(redeemAccessCode(db, agent("newcomer"), "HW-STAR-TER2")).rejects.toThrow(/write your answers/);
    expect((await db.accessCode.findFirstOrThrow({ where: { code: "HW-STAR-TER2" } })).status).toBe("UNUSED");
  });
});

describe("writing the answers", () => {
  const answer = async (texts: string[]) => {
    const id = await startAttempt(db, agent("newcomer"), ids.starterLesson);
    const { questions } = await attemptForLearner(db, agent("newcomer"), id);
    expect(questions.every((q) => q.minChars === WRITTEN_ANSWER_MIN_CHARS)).toBe(true);
    return { id, result: await submitAttempt(db, agent("newcomer"), id, Object.fromEntries(questions.map((q, i) => [q.questionId, texts[i] ?? ""]))) };
  };
  const full = "My own written answer";

  it("a blank or too short box keeps the courses locked, whatever the pass mark, and can be retried", async () => {
    await enrol(db, agent("newcomer"), ids.starter);
    expect((await answer([full, full, full, ""])).result).toMatchObject({ passed: false, pendingReview: false, scorePercent: 75 });
    await db.courseLesson.update({ where: { id: ids.starterLesson }, data: { passingScore: 50 } });
    await db.academyCourse.update({ where: { id: ids.starter }, data: { completionRequiresQuizPass: false } });
    expect((await answer([full, full, full, "   ok     "])).result).toMatchObject({ passed: false, pendingReview: false, courseCompleted: false });
    expect((await coursesLockedFor(db, agent("newcomer"))).locked).toBe(true);
  });

  it("all four boxes filled in completes the course at once, saves the answers, and opens the rest", async () => {
    const { id, result } = await answer([full, full, full, full]);
    expect(result).toMatchObject({ passed: true, pendingReview: false, scorePercent: 100, courseCompleted: true });
    expect((await attemptForLearner(db, agent("newcomer"), id)).questions.map((q) => q.answer)).toEqual([full, full, full, full]);
    expect((await coursesLockedFor(db, agent("newcomer"))).locked).toBe(false);
    await enrol(db, agent("newcomer"), ids.other);
    expect((await onboardingFor(db, agent("newcomer"))).done).toBe(true);
  });

  it("short answers in any other course still wait for the coach", async () => {
    const lesson = await db.courseLesson.findFirstOrThrow({ where: { module: { courseId: ids.other } } });
    await saveQuestion(db, admin(), ids.other, lesson.id, { type: "SHORT_ANSWER", prompt: "Tell the coach about you" });
    const id = await startAttempt(db, agent("newcomer"), lesson.id);
    const { questions } = await attemptForLearner(db, agent("newcomer"), id);
    expect(questions[0].minChars).toBeUndefined();
    expect(await submitAttempt(db, agent("newcomer"), id, { [questions[0].questionId]: full })).toMatchObject({ passed: null, pendingReview: true });
  });
});

describe("turning it off", () => {
  it("never locks behind a course nobody can finish", async () => {
    await db.user.update({ where: { id: people.current.user }, data: { createdAt: new Date() } });
    expect((await coursesLockedFor(db, agent("current"))).locked).toBe(true);
    await db.academyCourse.update({ where: { id: ids.starter }, data: { status: "ARCHIVED" } });
    expect((await coursesLockedFor(db, agent("current"))).locked).toBe(false);
    await db.academyCourse.update({ where: { id: ids.starter }, data: { status: "PUBLISHED" } });
  });

  it("switching off opens the courses; switching on again starts a new cut-off", async () => {
    const off = await updateStarterCourse(db, admin(), { courseId: ids.starter, lockOthers: false });
    expect(off.effectiveFrom).toBeNull();
    expect((await coursesLockedFor(db, agent("current"))).locked).toBe(false);
    await updateStarterCourse(db, admin(), { courseId: ids.starter, lockOthers: true });
    expect((await coursesLockedFor(db, agent("current"))).locked).toBe(false);
  });
});
