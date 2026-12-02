import type { Metadata } from "next";
import { prisma } from "@/server/db/client";
import { requireActor } from "@/server/auth/require-actor";
import { authorize } from "@/server/policies/authorize";
import { getPaymentDetailsForAdmin } from "@/server/services/manual-payment.service";
import { Banner, Card } from "@/components/app/ui";
import { PaymentDetailsForm } from "@/components/payments/PaymentDetailsForm";

export const metadata: Metadata = { title: "Academy · Payment details" };

export default async function StaffPaymentDetailsPage() {
  const actor = await requireActor();
  authorize(actor, "settings.manage");
  const d = await getPaymentDetailsForAdmin(prisma, actor);
  return (
    <div className="space-y-5">
      <Card title="GCash, QR and bank payment details" description="What a buyer sees when they choose to pay Hirewise directly. They send the money, then tell you the reference number or a screenshot, and you approve it under Payments before the course unlocks.">
        <PaymentDetailsForm enabled={d.enabled} gcashName={d.gcashName} gcashNumber={d.gcashNumber} bankDetails={d.bankDetails} instructions={d.instructions} qrUrl={d.qrUrl} />
      </Card>
      <Banner tone="info" title="Tips">Use a GCash Business or bank account that you check often, and ask your accountant about receipts and taxes. Only turn this on once the details above are correct, because buyers will send real money to them.</Banner>
    </div>
  );
}
