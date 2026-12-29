import { z } from "zod";
import type { Db, PrismaClient } from "@/server/db/types";
import type { Actor } from "@/server/auth/actor";
import { authorize } from "@/server/policies/authorize";
import { UserMessageError } from "@/server/policies/user-message-error";
import { academyRepository } from "@/server/repositories/academy.repository";
import { onboardingRepository } from "@/server/repositories/onboarding.repository";
import { quizRepository } from "@/server/repositories/quiz.repository";
import { settingRepository } from "@/server/repositories/setting.repository";
import { audit } from "@/server/audit/audit";
import { getSetting, type SettingValue } from "./setting.service";

/**
 * Starter course: one free course whose written answers are accepted as soon as every box is filled in (no coach
 * review), and which can hold back every other course until it is completed. The lock reaches only talent who signed up
 * after it was switched on, so current learners keep their access. It stops new enrolments and nothing else: a course
 * somebody is already enrolled in never closes.
 */
export const STARTER_COURSE_SETTING = "starterCourse" as const;
export type StarterCourseConfig = SettingValue<"starterCourse">;

export function getStarterCourseConfig(db: Db | PrismaClient): Promise<StarterCourseConfig> {
  return getSetting(db, STARTER_COURSE_SETTING);
}

type StarterCandidate = NonNullable<Awaited<ReturnType<typeof academyRepository.findCourse>>>;

const isOpenToAll = (c: Pick<StarterCandidate, "status" | "externalUrl" | "priceCents">) => c.status === "PUBLISHED" && !c.externalUrl && c.priceCents === 0;

/** Written answers in the starter course need no coach, whether or not the lock is on. */
export async function acceptsWrittenAnswers(db: Db | PrismaClient, courseId: string): Promise<boolean> {
  return (await getStarterCourseConfig(db)).courseId === courseId;
}

export type StarterLock = { courseId: string; title: string; done: boolean };

/** The starter course as it applies to this learner, or null when it does not (off, a current learner, or not live). */
export async function starterCourseFor(db: PrismaClient, actor: Actor): Promise<StarterLock | null> {
  if (actor.role !== "AGENT" || !actor.agentProfileId) return null;
  const cfg = await getStarterCourseConfig(db);
  if (!cfg.lockOthers || !cfg.courseId || !cfg.effectiveFrom) return null;
  const user = await onboardingRepository.userBasics(db, actor.userId);
  if (!user || user.createdAt.getTime() < new Date(cfg.effectiveFrom).getTime()) return null;
  const course = await academyRepository.findCourse(db, cfg.courseId);
  // If the course is archived, priced, or moved to a partner nobody could complete it, so it must not lock anything.
  if (!course || !isOpenToAll(course)) return null;
  const enrollment = await academyRepository.findEnrollment(db, course.id, actor.agentProfileId);
  return { courseId: course.id, title: course.title, done: !!enrollment?.completion };
}

export const starterCourseSchema = z.object({ courseId: z.string().trim().max(60), lockOthers: z.boolean() });

/** Admin (course.manage) picks the starter course and switches the lock on or off. */
export async function updateStarterCourse(db: PrismaClient, actor: Actor, raw: z.input<typeof starterCourseSchema>): Promise<StarterCourseConfig> {
  authorize(actor, "course.manage");
  const input = starterCourseSchema.parse(raw);
  const courseId = input.courseId || null;
  if (!courseId && input.lockOthers) throw new UserMessageError("Pick the starter course before locking the others.");
  if (courseId) await assertCanStart(db, courseId);

  const current = await getStarterCourseConfig(db);
  // Switching the lock on, or moving it to another course, starts a new cut-off: everyone signed up by then is current.
  const continues = current.lockOthers && current.courseId === courseId;
  const next: StarterCourseConfig = { courseId, lockOthers: input.lockOthers, effectiveFrom: input.lockOthers ? (continues ? current.effectiveFrom : new Date().toISOString()) : null };
  await db.$transaction(async (tx) => {
    await settingRepository.upsert(tx, STARTER_COURSE_SETTING, next as never, actor.userId === "system" ? null : actor.userId);
    await audit(tx, { actor, action: "ONBOARDING_SETTINGS_CHANGED", entityType: "Setting", entityId: STARTER_COURSE_SETTING, previousValue: current, newValue: next });
  });
  return next;
}

async function assertCanStart(db: PrismaClient, courseId: string) {
  const course = await academyRepository.findCourse(db, courseId);
  if (!course || !isOpenToAll(course)) throw new UserMessageError("The starter course must be a published, free Hirewise course.");
  const lessons = course.modules.filter((m) => m.status === "PUBLISHED").flatMap((m) => m.lessons).filter((l) => l.status === "PUBLISHED" && l.isRequired);
  for (const l of lessons) {
    if ((await quizRepository.listForLesson(db, l.id, "PUBLISHED")).some((q) => q.type === "SHORT_ANSWER")) return;
  }
  throw new UserMessageError("The starter course needs a required lesson with at least one short answer question.");
}

/** Staff form: the current choice and the free courses that can be picked. */
export async function starterCourseAdminView(db: PrismaClient, actor: Actor) {
  authorize(actor, "course.manage");
  const [config, courses] = await Promise.all([getStarterCourseConfig(db), academyRepository.listCourses(db, { status: ["PUBLISHED"] })]);
  return { config, options: courses.filter(isOpenToAll).map((c) => ({ id: c.id, title: c.title })) };
}
