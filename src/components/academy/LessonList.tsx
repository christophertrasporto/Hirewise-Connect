import Link from "next/link";
import { Check, Lock } from "lucide-react";
import { LESSON_TYPE_META } from "@/components/academy/lesson-meta";
import type { LessonModule, LessonProgressMap } from "@/components/academy/LessonContent";
import { cn } from "@/lib/cn";

const STATUS: Record<string, string> = { COMPLETED: "Completed", IN_PROGRESS: "In progress", RETAKE_REQUIRED: "Retake the quiz", FAILED: "Not passed", PENDING_REVIEW: "Awaiting review" };

/** Every lesson of an open course by module, numbered, with what the learner has done and which lessons are still locked. */
export function LessonList({ modules, courseId, progress, locked, currentId }: { modules: LessonModule[]; courseId: string; progress: LessonProgressMap; locked: Record<string, string>; currentId?: string }) {
  return (
    <ol className="space-y-4">
      {modules.map((m, mi) => m.lessons.length === 0 ? null : (
        <li key={m.id}>
          <p className="px-3 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink-500">Module {mi + 1} · {m.title}</p>
          <ol className="mt-1.5 space-y-1">
            {m.lessons.map((l, i) => {
              const done = progress[l.id]?.status === "COMPLETED";
              const lockReason = done ? undefined : locked[l.id];
              const row = (
                <>
                  <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold", done ? "bg-success-50 text-success-700" : l.id === currentId ? "bg-brand-600 text-white" : "bg-ink-100 text-ink-600")}>{done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-ink-900">{l.title}</span>
                    <span className="block text-[12.5px] text-ink-500">{LESSON_TYPE_META[l.contentType].label} · {lockReason ? "Locked" : STATUS[progress[l.id]?.status ?? ""] ?? "Not started"}</span>
                  </span>
                  {lockReason && <Lock className="h-3.5 w-3.5 shrink-0 text-ink-400" aria-hidden="true" />}
                </>
              );
              return (
                <li key={l.id}>
                  {lockReason ? (
                    <span className="flex items-center gap-3 rounded-[10px] px-3 py-2.5" title={lockReason}>{row}</span>
                  ) : (
                    <Link href={`/courses/${courseId}/lessons/${l.id}`} title={l.title} aria-current={l.id === currentId ? "page" : undefined} className={cn("flex items-center gap-3 rounded-[10px] px-3 py-2.5", l.id === currentId ? "bg-brand-50" : "hover:bg-ink-50")}>{row}</Link>
                  )}
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}
