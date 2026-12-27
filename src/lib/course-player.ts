/**
 * Which lesson the lesson player opens on: the first unfinished lesson that is not locked, or the last lesson once
 * everything open is finished. Null when the course has no lessons.
 */
export function playerStartLessonId(lessonIds: string[], progress: Record<string, { status: string } | undefined>, locked: Record<string, string>): string | null {
  return lessonIds.find((id) => progress[id]?.status !== "COMPLETED" && !locked[id]) ?? lessonIds.at(-1) ?? null;
}
