import { describe, expect, it } from "vitest";
import { playerStartLessonId } from "@/lib/course-player";

describe("the lesson the player opens on", () => {
  const ids = ["a", "b", "c"];
  const done = { status: "COMPLETED" };
  it("is the first unfinished lesson, including one waiting on its quiz", () => {
    expect(playerStartLessonId(ids, {}, {})).toBe("a");
    expect(playerStartLessonId(ids, { a: done, b: { status: "RETAKE_REQUIRED" } }, { c: 'Finish "b" first.' })).toBe("b");
  });
  it("skips locked lessons, and is the last lesson when everything is finished", () => {
    expect(playerStartLessonId(ids, { a: done }, { b: "locked" })).toBe("c");
    expect(playerStartLessonId(ids, { a: done, b: done, c: done }, {})).toBe("c");
  });
  it("is null for a course with no lessons", () => expect(playerStartLessonId([], {}, {})).toBeNull());
});
