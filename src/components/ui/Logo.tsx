import Link from "next/link";
import { cn } from "@/lib/cn";

/** Logo accent teal, matching the Hirewise Academy green. (public/brand/hirewise-connect-logo-blue.png, used in emails, is still the blue artwork.) */
export const LOGO_ACCENT = "#1a9e8c";

/** Hirewise Academy amber and sidebar green, so the two apps share one badge. */
const BADGE_FILL = "#F2B544";
const BADGE_INK = "#0F2E2B";

/**
 * The "H" mark on the amber badge used by the Hirewise Academy: two stems with a growth arrow
 * sweeping up through the crossbar, in dark green. It reads the same on light and dark surfaces.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("h-8 w-8", className)} fill="none">
      <rect width="32" height="32" rx="8" fill={BADGE_FILL} />
      {/* left stem */}
      <rect x="8" y="12.5" width="4.4" height="13" rx="0.8" fill={BADGE_INK} />
      {/* right stem */}
      <rect x="19.6" y="7" width="4.4" height="18.5" rx="0.8" fill={BADGE_INK} />
      {/* arrow sweeping from the foot of the left stem up through the crossbar */}
      <path d="M10.2 25.5 C 10.2 19.5, 13.5 16.6, 19.2 14.4" stroke={BADGE_INK} strokeWidth="3.4" strokeLinecap="round" />
      <path d="M17.4 9.8 L26.4 7.2 L24 16.2 Z" fill={BADGE_INK} />
    </svg>
  );
}

/**
 * Lock-up in the Hirewise Academy style: amber badge and "Hirewise Connect" in the display face.
 * `inverted` is for dark surfaces. `tagline` adds the strapline from the brand artwork where there is room.
 */
export function Logo({
  className,
  inverted = false,
  href = "/",
  tagline = false,
}: {
  className?: string;
  inverted?: boolean;
  href?: string;
  tagline?: boolean;
}) {
  const ink = inverted ? "text-white" : "text-ink-900";
  const muted = inverted ? "text-ink-300" : "text-ink-400";
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-2.5", className)} aria-label="Hirewise Connect home">
      <LogoMark className="shrink-0 transition-transform duration-300 group-hover:-translate-y-0.5" />
      <span className="flex flex-col leading-none">
        <span className={cn("font-display text-[17px] font-bold tracking-[-0.01em] whitespace-nowrap", ink)}>Hirewise Connect</span>
        {tagline && (
          <span className={cn("mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[8.5px] font-semibold uppercase tracking-[0.16em]", muted)}>
            {["Courses", "Training", "Certification", "Coaches"].map((word, i) => (
              <span key={word} className="inline-flex items-center gap-x-1.5">
                {i > 0 && <span aria-hidden="true" className="h-[3px] w-[3px] rounded-full" style={{ background: LOGO_ACCENT }} />}
                {word}
              </span>
            ))}
          </span>
        )}
      </span>
    </Link>
  );
}
