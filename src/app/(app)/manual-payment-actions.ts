"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/server/db/client";
import { requireActor } from "@/server/auth/require-actor";
import { toActionError, formString, type ActionResult } from "@/server/http/action-result";
import { approveManualPayment, createProofUploadUrl, createQrUploadUrl, rejectManualPayment, savePaymentDetails, submitManualPayment } from "@/server/services/manual-payment.service";

type Upload = { key: string; url: string; method: "PUT"; headers: Record<string, string> };

/** The buyer's screenshot: a one-time upload link, then the form sends the key back with the reference number. */
export async function requestProofUploadAction(input: { enrollmentId: string; contentType: string; sizeBytes: number }): Promise<ActionResult<Upload>> {
  try {
    const actor = await requireActor();
    return { ok: true, data: await createProofUploadUrl(prisma, actor, input.enrollmentId, { contentType: input.contentType, sizeBytes: input.sizeBytes }) };
  } catch (e) {
    return toActionError(e);
  }
}

/** "I paid": a reference number and/or a screenshot. Staff still have to approve before the course unlocks. */
export async function submitManualPaymentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    const enrollmentId = formString(fd, "enrollmentId");
    await submitManualPayment(prisma, actor, enrollmentId, { reference: formString(fd, "reference"), proofKey: formString(fd, "proofKey") });
    revalidatePath("/courses", "layout");
    revalidatePath("/staff/academy/payments");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function approveManualPaymentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    await approveManualPayment(prisma, actor, formString(fd, "id"));
    revalidatePath("/staff/academy/payments");
    revalidatePath("/staff/academy/purchases");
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
    revalidatePath("/staff/academy/payments");
    revalidatePath("/courses", "layout");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function requestQrUploadAction(input: { contentType: string; sizeBytes: number }): Promise<ActionResult<Upload>> {
  try {
    const actor = await requireActor();
    return { ok: true, data: await createQrUploadUrl(prisma, actor, input) };
  } catch (e) {
    return toActionError(e);
  }
}

/** Admin: the details buyers are shown. `qrKey` is set only when a new QR image was just uploaded; `removeQr` clears it. */
export async function savePaymentDetailsAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await requireActor();
    const qrKey = formString(fd, "removeQr") === "on" ? null : formString(fd, "qrKey") || undefined;
    await savePaymentDetails(prisma, actor, { enabled: formString(fd, "enabled") === "on", gcashName: formString(fd, "gcashName"), gcashNumber: formString(fd, "gcashNumber"), bankDetails: formString(fd, "bankDetails"), instructions: formString(fd, "instructions") }, qrKey);
    revalidatePath("/staff/academy/payment-details");
    revalidatePath("/courses", "layout");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
