"use client";

import { useActionState } from "react";
import { saveStarterCourseAction } from "@/app/(app)/onboarding-actions";
import { idle } from "@/server/http/action-result";
import { Checkbox, Field, FormAlert, Select, SubmitButton } from "@/components/ui/Form";

export function StarterCourseAdminForm({ courseId, lockOthers, effectiveFrom, options }: { courseId: string | null; lockOthers: boolean; effectiveFrom: string | null; options: Array<{ id: string; title: string }> }) {
  const [state, action] = useActionState(saveStarterCourseAction, idle);
  return (
    <form action={action} className="space-y-5" noValidate>
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Free course" htmlFor="sc-course" hint="A published free course with a required lesson that has short answer questions. Its written answers are accepted as soon as every box is filled in.">
          <Select id="sc-course" name="courseId" key={courseId ?? "none"} defaultValue={courseId ?? ""}>
            <option value="">None</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
          </Select>
        </Field>
        <div className="space-y-2 pt-7">
          <Checkbox name="lockOthers" key={String(lockOthers)} defaultChecked={lockOthers} label={<span><span className="font-semibold">Lock the other courses</span> <span className="text-ink-500">for new talent until they finish it</span></span>} />
          <p className="text-[12.5px] text-ink-400">{lockOthers && effectiveFrom ? `Applies to accounts created after ${new Date(effectiveFrom).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" })} (Manila time).` : "Applies only to accounts created after you switch it on."} Current learners keep their access.</p>
        </div>
      </div>
      {state.error && <FormAlert>{state.error}</FormAlert>}
      {state.ok && <FormAlert tone="success">Saved. Talent see the change on their next page load.</FormAlert>}
      <SubmitButton pendingText="Saving…">Save starter course</SubmitButton>
    </form>
  );
}
