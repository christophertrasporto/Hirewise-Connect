import { Award } from "lucide-react";
import { prisma } from "@/server/db/client";
import { listCertifiedAgents } from "@/server/services/certified-list.service";
import { ReferralCapture } from "@/components/marketing/ReferralCapture";
import { publicMetadata } from "@/lib/seo";

// Not offered to search engines: the page carries people's names and scores. The link itself is open to anyone.
export const metadata = publicMetadata({ title: "Certified agents", description: "Hirewise Connect certified agents, the skills they are certified in, and their scores.", path: "/certified-agents", noindex: true });
// Read on every visit, so someone who hides themselves disappears at once.
export const dynamic = "force-dynamic";

export default async function CertifiedAgentsPage() {
  const agents = await listCertifiedAgents(prisma);
  return (
    <section className="mx-auto max-w-[900px] px-4 py-16 sm:py-24">
      <ReferralCapture />
      <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-brand-700">Hirewise Connect</p>
      <h1 className="mt-2 font-display text-[2rem] font-extrabold leading-tight text-ink-900 sm:text-[2.6rem]">Certified agents</h1>
      <p className="mt-3 text-[15px] text-ink-600">People who hold a current Hirewise certification, the skills they are certified in, and their exam scores.</p>
      {agents.length === 0 ? (
        <p className="mt-8 rounded-3xl border border-ink-200 bg-ink-50/60 p-6 text-[14px] text-ink-600">No certified agents are listed yet.</p>
      ) : (
        <ul className="mt-8 space-y-4">
          {agents.map((a, i) => (
            <li key={i} className="rounded-3xl border border-ink-200 p-5 sm:p-6">
              <h2 className="text-[17px] font-bold text-ink-900">{a.name}</h2>
              <ul className="mt-3 divide-y divide-ink-100">
                {a.certifications.map((c, j) => (
                  <li key={j} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-2 text-[14.5px] font-semibold text-ink-800"><Award className="h-4 w-4 shrink-0 text-brand-700" /> {c.name}</p>
                      {c.skills.length > 0 && <p className="mt-1 text-[13px] text-ink-500">{c.skills.join(" · ")}</p>}
                    </div>
                    {c.score !== null && <p className="text-[14px] text-ink-600">Score <span className="font-bold text-ink-900">{c.score}%</span></p>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
