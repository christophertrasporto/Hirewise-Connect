"use client";

import Link from "next/link";
import { useActionState } from "react";
import { setCertifiedListVisibilityAction } from "@/app/(app)/actions";
import { idle } from "@/server/http/action-result";
import { FormAlert, SubmitButton } from "@/components/ui/Form";

/** Tells the agent they are on the public list and lets them switch themselves off (or back on). */
export function CertifiedListToggle({ hidden }: { hidden: boolean }) {
  const [state, action] = useActionState(setCertifiedListVisibilityAction, idle);
  return (
    <form action={action} className="mt-3 space-y-2 border-t border-ink-100 pt-3">
      <input type="hidden" name="hidden" value={hidden ? "off" : "on"} />
      <p className="text-[13px] text-ink-600">
        {hidden ? "You are hidden from the public " : "Your short name, certifications, skills, and scores are shown on the public "}
        <Link href="/certified-agents" className="font-semibold text-brand-600 hover:text-brand-700">certified agents list</Link>.
      </p>
      <SubmitButton pendingText="Saving…" variant="outline">{hidden ? "Show me on the list" : "Hide me from the list"}</SubmitButton>
      {state.error && <FormAlert>{state.error}</FormAlert>}
    </form>
  );
}
