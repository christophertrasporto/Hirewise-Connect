"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { approveManualPaymentAction, rejectManualPaymentAction } from "@/app/(app)/manual-payment-actions";
import { idle } from "@/server/http/action-result";
import { FormAlert, Input, SubmitButton } from "@/components/ui/Form";

export type QueueClaim = { id: string; buyerName: string; buyerProfileId: string; courseTitle: string; amountLabel: string; paymentCode: string; reference: string | null; hasProof: boolean; submittedLabel: string; canApprove: boolean; approveBlockedReason: string | null };

function ClaimRow({ c }: { c: QueueClaim }) {
  const [approve, approveAction] = useActionState(approveManualPaymentAction, idle);
  const [reject, rejectAction] = useActionState(rejectManualPaymentAction, idle);
  const done = approve.ok || reject.ok;
  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-col gap-1 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-[15px] font-semibold text-ink-900"><Link href={`/staff/talent/${c.buyerProfileId}`} className="hover:text-brand-700">{c.buyerName}</Link> <span className="font-normal text-ink-400">· {c.courseTitle}</span></p>
          <p className="text-[12.5px] text-ink-500">{c.amountLabel} · sent {c.submittedLabel} · payment code {c.paymentCode}</p>
          <p className="mt-1 text-[13px] text-ink-700">
            {c.reference ? <>Reference <span className="font-mono font-semibold">{c.reference}</span></> : "No reference number"}
            {c.hasProof && <> · <a href={`/api/academy/manual-payments/${c.id}/proof`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:text-brand-800">Open screenshot <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a></>}
          </p>
        </div>
        {done ? <FormAlert tone="success">{approve.ok ? "Approved. The course is unlocked." : "Rejected. The buyer was told why."}</FormAlert> : (
          <div className="flex flex-col gap-2 lg:items-end">
            <form action={approveAction}>
              <input type="hidden" name="id" value={c.id} />
              <SubmitButton variant="primary" pendingText="Approving…" disabled={!c.canApprove} className="h-10 text-[13.5px]">Approve</SubmitButton>
            </form>
            {c.approveBlockedReason && <p className="max-w-xs text-[12.5px] text-red-600">{c.approveBlockedReason}</p>}
          </div>
        )}
      </div>
      {approve.error && <FormAlert>{approve.error}</FormAlert>}
      {!done && (
        <form action={rejectAction} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={c.id} />
          <Input name="reason" placeholder="Reject: why (the buyer sees this)" className="h-10 max-w-sm text-[13.5px]" aria-label="Reason for rejecting" />
          <SubmitButton variant="outline" pendingText="Rejecting…" className="h-10 text-[13.5px]">Reject</SubmitButton>
          {reject.error && <FormAlert>{reject.error}</FormAlert>}
        </form>
      )}
    </li>
  );
}

/** Staff: GCash, QR, and bank payments buyers say they made. Approve only after checking the money arrived. */
export function ManualPaymentQueue({ claims }: { claims: QueueClaim[] }) {
  return <ul className="divide-y divide-ink-100">{claims.map((c) => <ClaimRow key={c.id} c={c} />)}</ul>;
}
