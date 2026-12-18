"use client";

import { useRouter } from "next/navigation";
import { Uploader } from "./Uploader";
import { Recorder } from "@/components/phase5/Recorder";

/** Intros are video only. A new upload goes live at once and replaces the earlier video. */
export function MediaUploads() {
  const router = useRouter();
  return (
    <div className="space-y-3">
      <Uploader kind="VIDEO" accept="video/mp4,video/webm,video/quicktime" label="Upload video introduction" hint="MP4, WebM, or MOV up to 200 MB. Replaces your current video." onDone={() => router.refresh()} />
      <Recorder kind="VIDEO" onDone={() => router.refresh()} />
    </div>
  );
}
