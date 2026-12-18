import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/server/db/client";
import { requireActor } from "@/server/auth/require-actor";
import { listClientSafeQueue } from "@/server/services/client-safe-document.service";
import { ClientSafeReviewForm, DocumentLink } from "@/components/client-protection/Forms";
import { PageHeader, Card, StatusBadge, EmptyState, fmtDate } from "@/components/app/ui";
import { MediaPlayer } from "@/components/profile/MediaPlayer";
import { labelFor } from "@/lib/options";

export const metadata: Metadata = { title: "Client documents" };

/**
 * Client-safe documents (client protection, v2 phase 5). Media review is gone: intro videos go live on upload and are
 * cleared for clients at once. What still waits here is uploaded portfolio files and links, which need a person.
 */
export default async function ClientDocumentsPage() {
  const actor = await requireActor();
  const clientSafe = await listClientSafeQueue(prisma, actor);
  return (
    <>
      <PageHeader eyebrow="Client documents" title={`Waiting to be cleared for clients (${clientSafe.length})`} description="Clients only ever open items with status Approved for client. Generated profile and certificate PDFs are redacted automatically, and intro videos are cleared on upload; uploaded files and links need a reviewer." />
      {clientSafe.length === 0 ? <EmptyState title="Nothing waiting" description="Every item has been cleared or rejected for client viewing." /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {clientSafe.map((d) => (
            <Card key={d.id} title={<span className="flex items-center gap-2">{labelFor(d.type)} <StatusBadge status={d.status} /></span>} description={<><Link href={`/staff/talent/${d.agent.id}`} className="font-semibold text-brand-600">{d.agent.displayName}</Link> · clients see “{d.agent.clientLabel ?? "label pending"}” · {d.agent.primaryRole ?? "—"} · created {fmtDate(d.createdAt)}</>}>
              {d.autoNote && <p className="text-[13px] text-ink-600">{d.autoNote}</p>}
              {d.findings.length > 0 && <p className="mt-1 text-[12.5px] text-gold-700">Scan found: {d.findings.join(", ")}.</p>}
              <div className="mt-2 flex flex-wrap gap-3">
                {(d.sourceType === "VIDEO" || d.sourceType === "RECORDING") && <MediaPlayer type={d.sourceType} id={d.sourceId} />}
                {(d.sourceType !== "VIDEO" && d.sourceType !== "RECORDING") && <DocumentLink id={d.id} label={d.isExternalLink ? "Open external link" : d.hasSanitized ? "Open generated PDF" : "Open original"} />}
              </div>
              <div className="mt-4"><ClientSafeReviewForm doc={d} /></div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
