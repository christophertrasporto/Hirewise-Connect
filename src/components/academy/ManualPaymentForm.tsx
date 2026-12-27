"use client";

import { useActionState, useState } from "react";
import { submitManualPaymentAction } from "@/app/(app)/manual-payment-actions";
import { idle } from "@/server/http/action-result";
import { MANUAL_PAYMENT_NOTICE, type ManualWallet } from "@/lib/manual-payment";
import { Field, FormAlert, Input, SubmitButton } from "@/components/ui/Form";
import { cn } from "@/lib/cn";

type Wallet = { wallet: ManualWallet; label: string; accountName: string; imageUrl: string };

/** Pay by scanning Hirewise's QR, then enter the reference number. The course stays locked until staff approve it. */
export function ManualPaymentForm({ enrollmentId, priceLabel, wallets, declined }: { enrollmentId: string; priceLabel: string; wallets: Wallet[]; declined: { reference: string; reason: string } | null }) {
  const [state, action] = useActionState(submitManualPaymentAction, idle);
  const [chosen, setChosen] = useState(wallets[0].wallet);
  // Kept here because a form action resets uncontrolled fields, and a refused number should stay visible to correct.
  const [reference, setReference] = useState("");
  const w = wallets.find((x) => x.wallet === chosen) ?? wallets[0];
  const fe = state.fieldErrors ?? {};
  return (
    <div className="space-y-5">
      {declined && (
        <FormAlert>
          Reference {declined.reference} was not approved: {declined.reason} Check the number on your receipt and enter it again.
        </FormAlert>
      )}
      {wallets.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Where to send the payment">
          {wallets.map((x) => (
            <button key={x.wallet} type="button" aria-pressed={x.wallet === w.wallet} onClick={() => setChosen(x.wallet)} className={cn("h-10 rounded-[10px] border px-4 text-[13.5px] font-semibold", x.wallet === w.wallet ? "border-brand-600 bg-brand-50 text-brand-700" : "border-ink-200 bg-white text-ink-700 hover:bg-ink-50")}>
              {x.label}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-6 sm:grid-cols-[300px_1fr]">
        <div className="text-center">
          {/* A signed redirect to private storage, so next/image cannot optimise it. The QR keeps a white background in dark mode, or phones cannot scan it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={w.imageUrl} src={w.imageUrl} alt={`${w.label} QR code`} className="mx-auto w-full max-w-[300px] rounded-2xl border border-ink-100" style={{ backgroundColor: "#ffffff" }} />
          {w.accountName && <p className="mt-2 text-[13.5px] font-semibold text-ink-900">{w.accountName}</p>}
          <a href={w.imageUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[13px] font-semibold text-brand-700 hover:text-brand-800">
            Open the QR image
          </a>
        </div>
        <form action={action} className="space-y-4" noValidate>
          <input type="hidden" name="enrollmentId" value={enrollmentId} />
          <input type="hidden" name="wallet" value={w.wallet} />
          <ol className="list-decimal space-y-1 pl-5 text-[14px] text-ink-700">
            <li>Scan the QR code with your {w.wallet === "GCASH" ? "GCash" : "Maya or bank"} app. On the same phone, open the QR image, save it, and upload it in the app.</li>
            <li>
              Send exactly <strong className="text-ink-900">{priceLabel}</strong>.
            </li>
            <li>Enter the reference number from your receipt.</li>
          </ol>
          <Field label="Reference number" htmlFor="mp-ref" error={fe.reference}>
            <Input id="mp-ref" name="reference" value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" spellCheck={false} maxLength={60} required invalid={!!fe.reference} />
          </Field>
          <FormAlert tone="info">{MANUAL_PAYMENT_NOTICE}</FormAlert>
          <SubmitButton variant="primary" pendingText="Submitting…">
            Submit reference number
          </SubmitButton>
          {state.error && !fe.reference && <FormAlert>{state.error}</FormAlert>}
        </form>
      </div>
    </div>
  );
}
