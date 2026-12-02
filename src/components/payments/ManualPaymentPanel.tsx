"use client";

import { useActionState, useRef, useState } from "react";
import { Clock, ImagePlus, QrCode, X } from "lucide-react";
import { requestProofUploadAction, submitManualPaymentAction } from "@/app/(app)/manual-payment-actions";
import { idle } from "@/server/http/action-result";
import { putFile } from "@/lib/direct-upload";
import { PROOF_MAX_BYTES, PROOF_MIMES } from "@/lib/manual-payment";
import { Field, FormAlert, Input, SubmitButton } from "@/components/ui/Form";

export type ManualPaymentPanelProps = {
  enrollmentId: string;
  priceLabel: string;
  code: string;
  details: { gcashName: string; gcashNumber: string; bankDetails: string; instructions: string; qrUrl: string | null };
  claim: { status: "SUBMITTED" | "APPROVED" | "REJECTED"; reference: string | null; hasProof: boolean; rejectReason: string | null } | null;
};

/**
 * Pay Hirewise by GCash, QR code, or bank transfer: where to send the money, the code to write in the message, and a form
 * to say "I paid" with a reference number and/or a screenshot. Sending it only starts a check; staff unlock the course.
 */
export function ManualPaymentPanel({ enrollmentId, priceLabel, code, details, claim }: ManualPaymentPanelProps) {
  const [state, action] = useActionState(submitManualPaymentAction, idle);
  const file = useRef<HTMLInputElement>(null);
  const [proofKey, setProofKey] = useState("");
  const [proofName, setProofName] = useState("");
  const [phase, setPhase] = useState<{ kind: "idle" } | { kind: "uploading"; progress: number } | { kind: "error"; message: string }>({ kind: "idle" });
  const busy = phase.kind === "uploading";

  if (claim?.status === "SUBMITTED" || state.ok) {
    return (
      <div className="rounded-card border border-gold-200 bg-gold-50 p-4" role="status">
        <p className="flex items-center gap-2 text-[14.5px] font-semibold text-ink-900"><Clock className="h-4 w-4 text-gold-700" aria-hidden="true" /> Payment under review</p>
        <p className="mt-1 text-[13.5px] text-ink-600">Hirewise is checking that your {priceLabel} payment arrived. Your course unlocks as soon as it is approved, usually within one business day.{claim?.reference ? ` Reference: ${claim.reference}.` : ""}</p>
      </div>
    );
  }

  async function upload(f: File) {
    if (!(f.type in PROOF_MIMES)) return setPhase({ kind: "error", message: "Use a PNG, JPG, or WebP screenshot." });
    if (f.size > PROOF_MAX_BYTES) return setPhase({ kind: "error", message: `The screenshot is too large. Maximum is ${Math.round(PROOF_MAX_BYTES / 1024 / 1024)} MB.` });
    setPhase({ kind: "uploading", progress: 0 });
    const req = await requestProofUploadAction({ enrollmentId, contentType: f.type, sizeBytes: f.size });
    if (!req.ok || !req.data) return setPhase({ kind: "error", message: req.error ?? "The upload could not start." });
    const sent = await putFile(req.data, f, (progress) => setPhase({ kind: "uploading", progress }));
    if (!sent) return setPhase({ kind: "error", message: "The upload failed. Check your connection and try again." });
    setProofKey(req.data.key);
    setProofName(f.name);
    setPhase({ kind: "idle" });
  }

  function clearProof() {
    setProofKey("");
    setProofName("");
    if (file.current) file.current.value = "";
  }

  return (
    <div className="space-y-4">
      {claim?.status === "REJECTED" && <FormAlert>We could not confirm your last payment: {claim.rejectReason}. Send the reference number or a screenshot again below.</FormAlert>}
      <div className="rounded-card border border-ink-100 bg-white p-4">
        <p className="text-[14.5px] font-semibold text-ink-900">Send {priceLabel} to Hirewise</p>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row">
          {details.qrUrl && (
            <div className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={details.qrUrl} alt="Payment QR code" className="h-44 w-44 rounded-xl border border-ink-100 object-contain" />
              <p className="mt-1 flex items-center justify-center gap-1 text-[12px] text-ink-500"><QrCode className="h-3.5 w-3.5" aria-hidden="true" /> Scan to pay</p>
            </div>
          )}
          <dl className="min-w-0 space-y-2 text-[14px]">
            {details.gcashNumber && <div><dt className="text-[12.5px] text-ink-500">GCash</dt><dd className="font-semibold text-ink-900">{details.gcashNumber}{details.gcashName ? ` · ${details.gcashName}` : ""}</dd></div>}
            {details.bankDetails && <div><dt className="text-[12.5px] text-ink-500">Bank transfer</dt><dd className="whitespace-pre-line text-ink-800">{details.bankDetails}</dd></div>}
            <div><dt className="text-[12.5px] text-ink-500">Write this in the payment message</dt><dd className="font-mono text-[15px] font-bold text-ink-900">{code}</dd></div>
            {details.instructions && <p className="whitespace-pre-line text-[13px] text-ink-600">{details.instructions}</p>}
          </dl>
        </div>
      </div>

      <form action={action} className="space-y-3 rounded-card border border-ink-100 bg-white p-4" noValidate>
        <p className="text-[14.5px] font-semibold text-ink-900">After you pay, tell us</p>
        <input type="hidden" name="enrollmentId" value={enrollmentId} />
        <input type="hidden" name="proofKey" value={proofKey} />
        <Field label="Reference number" htmlFor="mp-reference" hint="The reference or transaction number in your GCash or bank receipt." error={state.fieldErrors?.reference}>
          <Input id="mp-reference" name="reference" autoComplete="off" placeholder="e.g. 5012 345 678 901" invalid={!!state.fieldErrors?.reference} />
        </Field>
        <div>
          <p className="mb-1.5 text-[13.5px] font-semibold text-ink-800">Screenshot of your payment</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-ink-200 bg-white px-4 text-[13.5px] font-semibold text-ink-800 hover:bg-ink-50 ${busy ? "pointer-events-none opacity-60" : ""}`}>
              <ImagePlus className="h-4 w-4" aria-hidden="true" /> {proofKey ? "Replace screenshot" : "Add screenshot"}
              <input ref={file} type="file" accept={Object.keys(PROOF_MIMES).join(",")} className="sr-only" disabled={busy} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
            </label>
            {proofKey && <span className="inline-flex items-center gap-1 text-[13px] text-ink-600">{proofName} <button type="button" onClick={clearProof} aria-label="Remove screenshot" className="text-ink-400 hover:text-ink-900"><X className="h-3.5 w-3.5" /></button></span>}
            {phase.kind === "uploading" && <span className="text-[13px] text-ink-500" role="status">Uploading… {phase.progress}%</span>}
          </div>
          {phase.kind === "error" && <div className="mt-2"><FormAlert>{phase.message}</FormAlert></div>}
        </div>
        <p className="text-[12.5px] text-ink-500">Send the reference number, a screenshot, or both. Hirewise checks it before your course unlocks.</p>
        {state.error && !state.fieldErrors?.reference && <FormAlert>{state.error}</FormAlert>}
        <SubmitButton variant="primary" disabled={busy} pendingText="Sending…">I have paid</SubmitButton>
      </form>
    </div>
  );
}
