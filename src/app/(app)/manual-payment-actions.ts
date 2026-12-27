"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db/client";
import { requireActor } from "@/server/auth/require-actor";
import { toActionError, formString, type ActionResult } from "@/server/http/action-result";
import { approveManualPayment, createManualQrUploadUrl, rejectManualPayment, saveManualQr, submitManualPayment } from "@/server/services/manual-payment.service";
import type { ManualWallet } from "@/lib/manual-payment";

const STAFF_PAGE = "/staff/academy/qr-payments";

/** Learner: the reference number of a payment sent to the QR code. Opens nothing; staff approve it. */
export async function submitManualPaymentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    await submitManualPayment(prisma, actor, { enrollmentId: formString(fd, "enrollmentId"), wallet: formString(fd, "wallet") as ManualWallet, reference: formString(fd, "reference") });
    revalidatePath("/courses", "layout");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function approveManualPaymentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    await approveManualPayment(prisma, actor, formString(fd, "id"));
    revalidatePath("/staff/academy", "layout");
    revalidatePath("/courses", "layout");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function rejectManualPaymentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    await rejectManualPayment(prisma, actor, formString(fd, "id"), formString(fd, "reason"));
    revalidatePath("/staff/academy", "layout");
    revalidatePath("/courses", "layout");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

/** Presigned PUT for a QR image. The browser uploads, then saveManualQrAction puts it in use. */
export async function requestManualQrUploadAction(input: { wallet: ManualWallet; contentType: string; sizeBytes: number }): Promise<ActionResult<{ key: string; url: string; method: "PUT"; headers: Record<string, string> }>> {
  try {
    const actor = await requireActor();
    return { ok: true, data: await createManualQrUploadUrl(actor, input) };
  } catch (e) {
    return toActionError(e);
  }
}

export async function saveManualQrAction(input: { wallet: ManualWallet; key?: string | null; accountName?: string }): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    await saveManualQr(prisma, actor, input);
    revalidatePath(STAFF_PAGE);
    revalidatePath("/courses", "layout");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
