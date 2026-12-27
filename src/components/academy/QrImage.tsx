import { cn } from "@/lib/cn";

/**
 * A payment QR in one fixed frame, so every wallet's image shows at the same size whatever its shape. A tall phone
 * screenshot keeps its top part, where the QR is. Staff see the same frame they give learners, so a bad crop shows at upload.
 */
export function QrImage({ src, label, className }: { src: string; label: string; className?: string }) {
  // A signed redirect to private storage, so next/image cannot optimise it. White behind it in dark mode too, or phones cannot scan it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={`${label} QR code`} className={cn("aspect-[12/13] w-full rounded-2xl border border-ink-100 object-cover object-top", className)} style={{ backgroundColor: "#ffffff" }} />;
}
