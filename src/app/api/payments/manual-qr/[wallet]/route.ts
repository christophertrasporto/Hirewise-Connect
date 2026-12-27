import { NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { getCurrentAuth } from "@/server/auth/require-actor";
import { manualQrImageUrl } from "@/server/services/manual-payment.service";
import { ForbiddenError, NotFoundError } from "@/server/policies/authorize";
import { isManualWallet } from "@/lib/manual-payment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Shows a payment QR image by redirecting to a short-lived signed URL. Signed-in talent and payment staff only. */
export async function GET(_req: Request, ctx: { params: Promise<{ wallet: string }> }) {
  const headers = { "Cache-Control": "no-store" };
  const auth = await getCurrentAuth();
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const wallet = (await ctx.params).wallet.toUpperCase();
  try {
    if (!isManualWallet(wallet)) throw new NotFoundError();
    return NextResponse.redirect(await manualQrImageUrl(prisma, auth.actor, wallet), { status: 302, headers });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) return NextResponse.json({ error: "Not found" }, { status: 404, headers });
    throw e;
  }
}
