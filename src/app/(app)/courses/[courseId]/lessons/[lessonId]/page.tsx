import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
import { prisma } from "@/server/db/client";
import { requireActor } from "@/server/auth/require-actor";
import { getEnrollmentForAgent } from "@/server/services/academy.service";
import { NotFoundError } from "@/server/policies/authorize";
import { Banner, Card, PageHeader } from "@/components/app/ui";
import { hasPlayer, LessonDetails, LessonMedia, StatusChip } from "@/components/academy/LessonContent";
import { LessonList } from "@/components/academy/LessonList";

export const metadata: Metadata = { title: "Lesson" };

/**
 * Lesson player for owners of the course, laid out like Hirewise Academy: the video or audio on top, the lesson with its
 * quiz under it, and every lesson of the course on the right. `/courses/<id>` opens here. Progress is tracked by the
 * players. Anyone who does not own the course is sent to the public course page, where the free previews are.
 */
export default async function LessonPlayerPage({ params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  const actor = await requireActor();
  const { courseId, lessonId } = await params;
  let data: Awaited<ReturnType<typeof getEnrollmentForAgent>>;
  try {
    data = await getEnrollmentForAgent(prisma, actor, courseId);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const { course, enrollment, lessonProgress, submissions, lockedLessons, courseProgress } = data;
  const owns = !!enrollment && !!course.modules && !("locked" in data && data.locked) && (enrollment.paymentStatus === "PAID" || enrollment.paymentStatus === "WAIVED" || enrollment.paymentStatus === "NOT_REQUIRED");
  if (!owns || !course.modules) redirect(`/academy/courses/${courseId}`);

  const flat = course.modules.flatMap((m) => m.lessons.map((l) => ({ lesson: l, module: m })));
  const index = flat.findIndex((x) => x.lesson.id === lessonId);
  if (index < 0) notFound();
  const { lesson, module } = flat[index];
  const progress = lessonProgress[lesson.id];
  const lockReason = progress?.status === "COMPLETED" ? undefined : lockedLessons[lesson.id];
  const lessonHref = (id: string) => `/courses/${courseId}/lessons/${id}`;
  const isOpen = (id: string) => lessonProgress[id]?.status === "COMPLETED" || !lockedLessons[id];
  const prev = flat[index - 1]?.lesson ?? null;
  const after = flat[index + 1]?.lesson ?? null;
  const next = after && isOpen(after.id) ? after : null;
  const moduleNo = course.modules.findIndex((m) => m.id === module.id) + 1;
  const lessonNo = module.lessons.findIndex((l) => l.id === lesson.id) + 1;
  const moduleCount = course.modules.filter((m) => m.lessons.length > 0).length;
  const doneCount = flat.filter((x) => lessonProgress[x.lesson.id]?.status === "COMPLETED").length;
  const overviewHref = `/courses/${courseId}?view=overview`;

  return (
    <>
      <Link href="/courses" className="mb-4 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-500 hover:text-ink-900"><ArrowLeft className="h-4 w-4" /> Courses</Link>
      <PageHeader title={course.title} description={`${moduleCount} module${moduleCount === 1 ? "" : "s"} · ${flat.length} lesson${flat.length === 1 ? "" : "s"}${courseProgress ? ` · ${courseProgress.percent}% complete` : ""}`} actions={<Link href={overviewHref} className="inline-flex h-10 items-center rounded-[10px] border border-ink-200 bg-white px-4 text-[13.5px] font-semibold text-ink-800 hover:bg-ink-50">Course overview</Link>} />
      {enrollment.status === "COMPLETED" && <div className="mb-6"><Banner tone="success" title="You finished this course">{course.certification ? `Certification: ${course.certification.name}. ` : ""}<Link href={overviewHref} className="font-semibold underline underline-offset-2">See the course overview</Link></Banner></div>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div key={lesson.id} className="min-w-0 space-y-5">
          {!lockReason && hasPlayer(lesson) && <LessonMedia lesson={lesson} courseId={courseId} progress={progress} />}
          <Card>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-500">Module {moduleNo} · {module.title}</p>
                <h2 className="mt-1 text-[19px] font-semibold text-ink-900">Lesson {lessonNo}: {lesson.title}</h2>
              </div>
              {!lockReason && <StatusChip status={progress?.status} />}
            </div>
            {lockReason ? (
              <p className="mt-4 flex items-start gap-2 rounded-2xl bg-ink-50 px-3.5 py-3 text-[13.5px] text-ink-600"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-gold-500" /> {lockReason}</p>
            ) : (
              <LessonDetails lesson={lesson} courseId={courseId} progress={progress} submission={submissions[lesson.id]} nextHref={next ? lessonHref(next.id) : null} />
            )}
          </Card>
          <nav className="flex items-center justify-between gap-3" aria-label="Lesson navigation">
            {prev ? <Link href={lessonHref(prev.id)} className="inline-flex min-w-0 items-center gap-2 rounded-[10px] border border-ink-200 bg-white px-4 py-2.5 text-[13.5px] font-semibold text-ink-800 hover:bg-ink-50"><ArrowLeft className="h-4 w-4 shrink-0" /> <span className="truncate">Previous: {prev.title}</span></Link> : <span />}
            {next ? <Link href={lessonHref(next.id)} className="inline-flex min-w-0 items-center gap-2 rounded-[10px] border border-ink-200 bg-white px-4 py-2.5 text-[13.5px] font-semibold text-ink-800 hover:bg-ink-50"><span className="truncate">Next: {next.title}</span> <ArrowRight className="h-4 w-4 shrink-0" /></Link> : <span />}
          </nav>
        </div>
        <aside className="min-w-0">
          <Card className="!p-3">
            <p className="px-3 pb-3 pt-2 text-[13.5px] font-semibold text-ink-600">Lessons · {doneCount} of {flat.length} complete</p>
            <LessonList modules={course.modules} courseId={courseId} progress={lessonProgress} locked={lockedLessons} currentId={lesson.id} />
          </Card>
        </aside>
      </div>
    </>
  );
}
