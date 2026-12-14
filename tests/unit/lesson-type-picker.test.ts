import { describe, expect, it } from "vitest";
import { LESSON_TYPE_META, lessonTypeChoices } from "@/components/academy/lesson-meta";

describe("lesson type picker", () => {
  it("offers Video, Audio, External link, Questions, and Assessment for a new lesson", () => {
    expect(lessonTypeChoices().map((t) => LESSON_TYPE_META[t].label)).toEqual(["Video", "Audio", "External link", "Questions", "Assessment"]);
  });

  it("keeps an older lesson's retired type selectable, so editing it does not hide what it is", () => {
    for (const type of ["DOCUMENT", "TEXT", "ASSIGNMENT"] as const) expect(lessonTypeChoices(type)).toContain(type);
  });
});
