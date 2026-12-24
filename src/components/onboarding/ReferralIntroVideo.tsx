import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card } from "@/components/app/ui";

/**
 * The referral program introduction, shown under the welcome video. It is optional: no progress is tracked, so it never
 * counts toward onboarding and never locks a course. The file ships with the app in public/videos.
 */
export function ReferralIntroVideo() {
  return (
    <Card title="Your referral income opportunity" description="Optional. A short introduction to the referral program that is already built into your account.">
      <video controls playsInline preload="none" poster="/videos/referral-intro.jpg" src="/videos/referral-intro.mp4" title="Your referral income opportunity" className="aspect-video w-full rounded-2xl bg-ink-900" />
      <Link href="/refer" className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-brand-700 hover:text-brand-800">Get your referral link <ArrowRight className="h-4 w-4" /></Link>
    </Card>
  );
}
