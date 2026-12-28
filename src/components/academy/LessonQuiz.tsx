"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock } from "lucide-react";
import { lessonQuizAction } from "@/app/(app)/quiz-actions";
import type { LessonQuizView } from "@/server/services/quiz.service";
import { AttemptReview, QuizRunner } from "@/components/academy/QuizRunner";
import { cn } from "@/lib/cn";

const primary = "inline-flex h-10 items-center rounded-[10px] bg-brand-600 px-4 text-[13.5px] font-semibold text-white hover:bg-brand-700 disabled:opacity-60";

/**
 * The quiz of an audio or video lesson, shown under the player once the media has been played. The questions load when
 * the section first comes on screen, so a course page full of closed lessons asks for nothing.
 */
export function LessonQuiz({ lessonId, courseId, nextHref }: { lessonId: string; courseId: string; /** The next lesson, once it is open: offered after a pass. */ nextHref: string | null }) {
  const root = useRef<HTMLElement>(null);
  const requested = useRef(false);
  const [quiz, setQuiz] = useState<LessonQuizView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (start = false) => {
      setBusy(true);
      setError(null);
      try {
        const r = await lessonQuizAction(lessonId, start);
        if (r.ok && r.data) setQuiz(r.data);
        else setError(r.error ?? "The quiz could not be loaded.");
      } catch {
        setError("The quiz could not be loaded. Check your connection and try again.");
      } finally {
        setBusy(false);
      }
    },
    [lessonId],
  );

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const seen = new IntersectionObserver(
      (entries) => {
        if (requested.current || !entries.some((e) => e.isIntersecting)) return;
        requested.current = true;
        seen.disconnect();
        void load();
      },
      { rootMargin: "300px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [load]);

  const attempt = quiz?.attempt ?? null;
  const open = attempt?.status === "IN_PROGRESS";
  const result = attempt?.result ?? null;

  return (
    <section ref={root} aria-label="Lesson quiz" className="mt-5 space-y-4 border-t border-ink-100 pt-5">
      <h3 className="text-[16px] font-semibold text-ink-900">
        Lesson quiz{quiz ? <span> · {quiz.questionCount} question{quiz.questionCount === 1 ? "" : "s"} · pass mark {quiz.passingScore}%{quiz.timeLimitMin ? ` · ${quiz.timeLimitMin} minutes` : ""}</span> : null}
      </h3>
      {!quiz && !error && <p className="text-[13.5px] text-ink-500">Loading questions…</p>}
      {error && (
        <div className="flex flex-wrap items-center gap-3" role="alert">
          <p className="text-[13.5px] font-medium text-red-600">{error}</p>
          <button type="button" onClick={() => void load()} disabled={busy} className="text-[13.5px] font-semibold text-brand-600 hover:text-brand-700">Try again</button>
        </div>
      )}

      {quiz && attempt && open && (
        <QuizRunner
          key={attempt.id}
          attemptId={attempt.id}
          questions={attempt.questions.map((q) => ({ questionId: q.questionId, type: q.type, prompt: q.prompt, points: q.points, choices: q.choices, minChars: q.minChars }))}
          expiresAt={attempt.expiresAt ? new Date(attempt.expiresAt).toISOString() : null}
          courseId={courseId}
          lessonId={lessonId}
          passingScore={attempt.passingScore}
          onSubmitted={() => void load()}
        />
      )}

      {quiz && attempt && !open && result && (
        <>
          <div role="status" className={cn("rounded-2xl px-4 py-3 text-[13.5px]", result.passed ? "bg-success-50 text-success-700" : result.pendingReview ? "bg-gold-50 text-gold-800" : "bg-red-50 text-red-700")}>
            <p className="flex items-center gap-1.5 font-semibold">
              {result.passed && <CheckCircle2 className="h-4 w-4" />}
              {result.pendingReview ? "Submitted. Your coach will review your written answers." : attempt.status === "EXPIRED" ? "Time ran out before you submitted." : result.passed ? `You passed with ${result.scorePercent}%.` : `You scored ${result.scorePercent}%. You need ${attempt.passingScore}% to pass.`}
            </p>
            {result.feedback && <p className="mt-1">Coach feedback: {result.feedback}</p>}
          </div>
          <AttemptReview compact questions={attempt.questions.map((q) => ({ ...q, answer: q.answer ?? null }))} />
        </>
      )}

      {quiz && !open && quiz.passed && nextHref && <Link href={nextHref} className={cn(primary, "gap-1.5")}>Next lesson <ArrowRight className="h-4 w-4" /></Link>}
      {quiz && !open && (
        quiz.canStart ? (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void load(true)} disabled={busy} className={quiz.passed && quiz.attemptsUsed > 0 ? "inline-flex h-10 items-center rounded-[10px] border border-ink-200 bg-white px-4 text-[13.5px] font-semibold text-ink-700 hover:bg-ink-50 disabled:opacity-60" : primary}>
              {busy ? "Opening…" : quiz.attemptsUsed === 0 ? "Start quiz" : quiz.passed ? "Retake quiz" : "Try again"}
            </button>
            {quiz.attemptsLeft !== null && <span className="text-[12.5px] text-ink-500">{quiz.attemptsLeft} attempt{quiz.attemptsLeft === 1 ? "" : "s"} left</span>}
          </div>
        ) : quiz.passed ? null : (
          <p className="flex items-start gap-2 rounded-2xl bg-ink-50 px-3.5 py-3 text-[13.5px] text-ink-600"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-gold-500" /> {quiz.blocked}</p>
        )
      )}
    </section>
  );
}
