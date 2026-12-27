"use client";

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, QrCode, Trash2 } from "lucide-react";
import { approveManualPaymentAction, rejectManualPaymentAction, requestManualQrUploadAction, saveManualQrAction } from "@/app/(app)/manual-payment-actions";
import { idle } from "@/server/http/action-result";
import { QR_IMAGE_MAX_BYTES, QR_IMAGE_MIMES, type ManualWallet } from "@/lib/manual-payment";
import { Field, FormAlert, Input, SubmitButton } from "@/components/ui/Form";

/** Approve or reject one waiting payment. A payment for a course that is already open can only be closed. */
export function ManualPaymentDecision({ id, alreadySettled }: { id: string; alreadySettled: boolean }) {
  const [approved, approve] = useActionState(approveManualPaymentAction, idle);
  const [rejected, reject] = useActionState(rejectManualPaymentAction, idle);
  const error = approved.error ?? rejected.error;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!alreadySettled && (
          <form action={approve}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton variant="primary" pendingText="Approving…" className="h-9 text-[13px]">Approve</SubmitButton>
          </form>
        )}
        <form action={reject} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={id} />
          <div className="w-56">
            <Input name="reason" placeholder={alreadySettled ? "Note" : "Reason (the learner sees it)"} aria-label={alreadySettled ? "Note for closing" : "Reason for rejecting"} maxLength={300} className="h-9 text-[13px]" />
          </div>
          <SubmitButton variant="outline" pendingText="Saving…" className="h-9 text-[13px]">{alreadySettled ? "Close" : "Reject"}</SubmitButton>
        </form>
      </div>
      {error && <p className="text-[12.5px] text-red-600" role="alert">{error}</p>}
    </div>
  );
}

type Phase = { kind: "idle" } | { kind: "busy" } | { kind: "saved" } | { kind: "error"; message: string };

/** Upload, replace, or remove one QR code, and the account name shown under it. */
export function ManualQrForm({ wallet, label, accountName, imageUrl }: { wallet: ManualWallet; label: string; accountName: string; imageUrl: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [name, setName] = useState(accountName);
  const busy = phase.kind === "busy";

  async function save(change: { key?: string | null; accountName?: string }) {
    const r = await saveManualQrAction({ wallet, ...change });
    if (!r.ok) return setPhase({ kind: "error", message: r.error ?? "That could not be saved." });
    setPhase({ kind: "saved" });
    router.refresh();
  }

  async function upload(f: File) {
    if (input.current) input.current.value = "";
    if (!(f.type in QR_IMAGE_MIMES)) return setPhase({ kind: "error", message: "Use a PNG, JPG, or WebP image." });
    if (f.size > QR_IMAGE_MAX_BYTES) return setPhase({ kind: "error", message: "The image is too large. Maximum is 2 MB." });
    setPhase({ kind: "busy" });
    const req = await requestManualQrUploadAction({ wallet, contentType: f.type, sizeBytes: f.size });
    if (!req.ok || !req.data) return setPhase({ kind: "error", message: req.error ?? "Upload could not start." });
    const sent = await fetch(req.data.url, { method: req.data.method, headers: req.data.headers, body: f }).then((r) => r.ok, () => false);
    if (!sent) return setPhase({ kind: "error", message: "The upload failed. Check your connection and try again." });
    await save({ key: req.data.key });
  }

  return (
    <div className="space-y-3 rounded-2xl border border-ink-100 p-4">
      <p className="text-[15px] font-semibold text-ink-900">{label}</p>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed redirect to private storage
        <img src={imageUrl} alt={`${label} QR code`} className="w-full max-w-[200px] rounded-xl border border-ink-100" style={{ backgroundColor: "#ffffff" }} />
      ) : (
        <div className="flex aspect-square w-full max-w-[200px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ink-200 bg-ink-50 p-4 text-center text-[12.5px] text-ink-500">
          <QrCode className="h-12 w-12 text-ink-300" aria-hidden="true" />
          No QR yet. Learners do not see this option until you upload one.
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-[10px] bg-brand-600 px-4 text-[13.5px] font-semibold text-white hover:bg-brand-700 ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <ImagePlus className="h-4 w-4" /> {busy ? "Saving…" : imageUrl ? "Replace QR" : "Upload QR"}
          <input ref={input} type="file" accept={Object.keys(QR_IMAGE_MIMES).join(",")} className="sr-only" disabled={busy} aria-label={`${label} QR image`} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        </label>
        {imageUrl && (
          <button type="button" disabled={busy} onClick={() => { setPhase({ kind: "busy" }); void save({ key: null }); }} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-ink-200 bg-white px-4 text-[13.5px] font-semibold text-ink-700 hover:bg-ink-50 disabled:opacity-60">
            <Trash2 className="h-4 w-4" /> Remove
          </button>
        )}
      </div>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); setPhase({ kind: "busy" }); void save({ accountName: name }); }}>
        <Field label="Account name (shown under the QR)" htmlFor={`qr-name-${wallet}`} className="flex-1">
          <Input id={`qr-name-${wallet}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="h-10" />
        </Field>
        <button type="submit" disabled={busy || name.trim() === accountName} className="h-10 rounded-[10px] border border-ink-200 bg-white px-4 text-[13.5px] font-semibold text-ink-800 hover:bg-ink-50 disabled:opacity-60">Save name</button>
      </form>
      {phase.kind === "error" && <FormAlert>{phase.message}</FormAlert>}
      {phase.kind === "saved" && <FormAlert tone="success">Saved.</FormAlert>}
    </div>
  );
}
