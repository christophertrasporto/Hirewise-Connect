import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/server/db/client";
import { requireActor } from "@/server/auth/require-actor";
import { can } from "@/server/policies/authorize";
import { listManualPayments, manualQrSettings } from "@/server/services/manual-payment.service";
import { formatMoney } from "@/server/views/seat.views";
import type { ManualPaymentStaffView } from "@/server/views/manual-payment.views";
import { Card, EmptyState } from "@/components/app/ui";
import { ManualPaymentDecision, ManualQrForm } from "@/components/academy/ManualPaymentStaff";

export const metadata: Metadata = { title: "Academy · QR payments" };

const STATUS: Record<ManualPaymentStaffView["status"], { label: string; tone: string }> = {
  WAITING: { label: "Waiting", tone: "bg-gold-50 text-gold-700" },
  APPROVED: { label: "Approved", tone: "bg-success-50 text-success-700" },
  NOT_APPROVED: { label: "Rejected", tone: "bg-red-50 text-red-700" },
  CLOSED: { label: "Closed", tone: "bg-ink-100 text-ink-600" },
};

/** Philippine time, to compare with the time on the GCash or bank statement. */
const at = (d: Date) => `${d.toLocaleString("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })} PHT`;

function Facts({ p }: { p: ManualPaymentStaffView }) {
  return (
    <div>
      <p className="text-[15px] font-semibold text-ink-900">
        <Link href={`/staff/talent/${p.buyerProfileId}`} className="hover:text-brand-700">{p.buyerName}</Link> <span className="font-normal text-ink-500">· {p.courseTitle}</span>
      </p>
      <p className="mt-0.5 text-[14px] text-ink-700">
        {formatMoney(p.amountMinor, p.currency)} by {p.walletLabel} · reference <strong className="select-all font-mono text-ink-900">{p.reference}</strong>
      </p>
      <p className="text-[12.5px] text-ink-500">Submitted {at(p.submittedAt)}</p>
    </div>
  );
}

export default async function StaffQrPaymentsPage() {
  const actor = await requireActor();
  const [{ waiting, decided }, qrs] = await Promise.all([listManualPayments(prisma, actor), can(actor, "wallet.manage") ? manualQrSettings(prisma, actor) : null]);
  return (
    <div className="space-y-5">
      <Card title={`Waiting for approval (${waiting.length})`} description="Find the reference number in your GCash, Maya, or bank account and check the amount. Approve only when the money has arrived: the course opens at once.">
        {waiting.length === 0 ? <EmptyState title="Nothing to check" /> : (
          <ul className="divide-y divide-ink-100">
            {waiting.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <Facts p={p} />
                  {p.alreadySettled && <p className="mt-1 text-[13px] font-semibold text-gold-700">This course was already paid or opened another way. Return the money if it was paid twice, then close this.</p>}
                </div>
                <ManualPaymentDecision id={p.id} alreadySettled={p.alreadySettled} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      {qrs && (
        <Card title="Your QR codes" description="Learners scan these to pay for courses priced in pesos. A new image replaces the old one at once.">
          <div className="grid gap-4 md:grid-cols-2">{qrs.map((q) => <ManualQrForm key={q.wallet} {...q} />)}</div>
        </Card>
      )}
      <Card title="Recent decisions" description="The latest 50. To record a refund, use Payments.">
        {decided.length === 0 ? <EmptyState title="No decisions yet" /> : (
          <ul className="divide-y divide-ink-100">
            {decided.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 py-3">
                <div>
                  <Facts p={p} />
                  {p.reason && <p className="text-[13px] text-ink-600">{p.reason}</p>}
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${STATUS[p.status].tone}`}>{STATUS[p.status].label}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
