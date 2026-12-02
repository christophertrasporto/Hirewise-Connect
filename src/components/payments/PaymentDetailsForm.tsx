"use client";

import { useActionState, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { requestQrUploadAction, savePaymentDetailsAction } from "@/app/(app)/manual-payment-actions";
import { idle } from "@/server/http/action-result";
import { putFile } from "@/lib/direct-upload";
import { PROOF_MIMES, QR_MAX_BYTES } from "@/lib/manual-payment";
import { Checkbox, Field, FormAlert, Input, SubmitButton, Textarea } from "@/components/ui/Form";

export type PaymentDetailsFormProps = { enabled: boolean; gcashName: string; gcashNumber: string; bankDetails: string; instructions: string; qrUrl: string | null };

/** Admin: the GCash number, QR image, bank details and note buyers are shown. Buyers only see them once this is switched on. */
export function PaymentDetailsForm(p: PaymentDetailsFormProps) {
  const [state, action] = useActionState(savePaymentDetailsAction, idle);
  const file = useRef<HTMLInputElement>(null);
  const [qrKey, setQrKey] = useState("");
  const [preview, setPreview] = useState<string | null>(p.qrUrl);
  const [removeQr, setRemoveQr] = useState(false);
  const [phase, setPhase] = useState<{ kind: "idle" } | { kind: "uploading"; progress: number } | { kind: "error"; message: string }>({ kind: "idle" });
  const busy = phase.kind === "uploading";

  async function upload(f: File) {
    if (!(f.type in PROOF_MIMES)) return setPhase({ kind: "error", message: "Use a PNG, JPG, or WebP image." });
    if (f.size > QR_MAX_BYTES) return setPhase({ kind: "error", message: `The image is too large. Maximum is ${Math.round(QR_MAX_BYTES / 1024 / 1024)} MB.` });
    setPhase({ kind: "uploading", progress: 0 });
    const req = await requestQrUploadAction({ contentType: f.type, sizeBytes: f.size });
    if (!req.ok || !req.data) return setPhase({ kind: "error", message: req.error ?? "The upload could not start." });
    if (!(await putFile(req.data, f, (progress) => setPhase({ kind: "uploading", progress })))) return setPhase({ kind: "error", message: "The upload failed. Try again." });
    setQrKey(req.data.key);
    setPreview(URL.createObjectURL(f));
    setRemoveQr(false);
    setPhase({ kind: "idle" });
  }

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="qrKey" value={qrKey} />
      <Checkbox name="enabled" defaultChecked={p.enabled} label="Let buyers pay by GCash, QR, or bank transfer" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="GCash number" htmlFor="pd-number"><Input id="pd-number" name="gcashNumber" defaultValue={p.gcashNumber} placeholder="09XX XXX XXXX" /></Field>
        <Field label="Name on the account" htmlFor="pd-name"><Input id="pd-name" name="gcashName" defaultValue={p.gcashName} placeholder="As shown in GCash" /></Field>
      </div>
      <div>
        <p className="mb-1.5 text-[13.5px] font-semibold text-ink-800">QR code image</p>
        {preview && !removeQr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Your payment QR code" className="mb-2 h-44 w-44 rounded-xl border border-ink-100 object-contain" />
        )}
        <div className="flex flex-wrap items-center gap-3">
          <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-ink-200 bg-white px-4 text-[13.5px] font-semibold text-ink-800 hover:bg-ink-50 ${busy ? "pointer-events-none opacity-60" : ""}`}>
            <ImagePlus className="h-4 w-4" aria-hidden="true" /> {preview && !removeQr ? "Replace QR image" : "Upload QR image"}
            <input ref={file} type="file" accept={Object.keys(PROOF_MIMES).join(",")} className="sr-only" disabled={busy} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
          {phase.kind === "uploading" && <span className="text-[13px] text-ink-500" role="status">Uploading… {phase.progress}%</span>}
          {preview && <label className="inline-flex items-center gap-2 text-[13px] text-ink-600"><input type="checkbox" name="removeQr" checked={removeQr} onChange={(e) => { setRemoveQr(e.target.checked); if (e.target.checked) { setQrKey(""); } }} /> Remove this image</label>}
        </div>
        {phase.kind === "error" && <div className="mt-2"><FormAlert>{phase.message}</FormAlert></div>}
        <p className="mt-1 text-[12px] text-ink-400">PNG, JPG, or WebP up to 2 MB. Save after uploading.</p>
      </div>
      <Field label="Bank transfer details (optional)" htmlFor="pd-bank"><Textarea id="pd-bank" name="bankDetails" defaultValue={p.bankDetails} rows={3} placeholder="Bank, account name, account number" /></Field>
      <Field label="Note to buyers (optional)" htmlFor="pd-note" hint="For example: your payment is checked within one business day."><Textarea id="pd-note" name="instructions" defaultValue={p.instructions} rows={2} /></Field>
      {state.error && <FormAlert>{state.error}</FormAlert>}
      {state.ok && <FormAlert tone="success">Saved.</FormAlert>}
      <SubmitButton pendingText="Saving…" disabled={busy}>Save payment details</SubmitButton>
    </form>
  );
}
