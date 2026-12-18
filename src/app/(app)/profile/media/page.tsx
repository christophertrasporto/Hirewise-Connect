import type { Metadata } from "next";
import { prisma } from "@/server/db/client";
import { requireActor } from "@/server/auth/require-actor";
import { getOwnProfile } from "@/server/services/agent.service";
import { PageHeader, Card, StatusBadge, EmptyState, fmtDate } from "@/components/app/ui";
import { MediaUploads } from "@/components/profile/MediaUploads";
import { MediaPlayer } from "@/components/profile/MediaPlayer";
import { labelFor } from "@/lib/options";

export const metadata: Metadata = { title: "Video introduction" };

export default async function MediaPage() {
  const actor = await requireActor();
  const p = await getOwnProfile(prisma, actor);
  return (
    <>
      <PageHeader title="Video introduction (optional)" description="A video is optional and never required to submit your profile. It shows on your profile as soon as it uploads, and a new upload replaces the old one. A good video is 60–120 seconds: who you are, what you do, and the campaigns you have worked." />
      <div className="max-w-2xl">
        <Card title="Video introduction">
          {p.videos.length === 0 ? (
            <EmptyState title="No video yet" description="Upload an MP4 or WebM up to 200 MB." />
          ) : (
            <ul className="mb-4 space-y-3">
              {p.videos.map((v) => (
                <li key={v.id} className="rounded-2xl border border-ink-100 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[14px] font-semibold text-ink-800">Uploaded {fmtDate(v.createdAt)}{v.durationSec ? ` · ${Math.floor(v.durationSec / 60)}:${String(v.durationSec % 60).padStart(2, "0")}` : ""}</p>
                    <StatusBadge status={v.status} />
                  </div>
                  {v.reviewFeedback && <p className="mt-2 rounded-xl bg-gold-50 px-3 py-2 text-[13px] text-gold-700"><span className="font-semibold">{labelFor(v.status)}:</span> {v.reviewFeedback}</p>}
                  {v.status !== "RETIRED" && <MediaPlayer type="VIDEO" id={v.id} />}
                </li>
              ))}
            </ul>
          )}
          <MediaUploads />
        </Card>
      </div>
    </>
  );
}
