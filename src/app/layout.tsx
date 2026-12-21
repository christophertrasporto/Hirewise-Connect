import type { Metadata } from "next";
import { Inter, Space_Grotesk, Instrument_Serif } from "next/font/google";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Headings use Space Grotesk, the display face of the Hirewise Academy.
const grotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-grotesk",
  display: "swap",
  weight: ["500", "600", "700"],
});

const instrument = Instrument_Serif({
  subsets: ["latin"],
  variable: "--font-instrument",
  display: "swap",
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: {
    default: "Hirewise Connect — Verified virtual assistants, managed by Hirewise",
    template: "%s · Hirewise Connect",
  },
  description:
    "Hirewise Connect is the agency-controlled talent marketplace of Hirewise Virtual Assistance Services. Discover certified, assessed virtual assistants. Hirewise handles pricing, interviews, contracts, deposits, and deployment.",
  // The real domain from APP_URL, so canonical, sitemap and share-card addresses are absolute and correct.
  metadataBase: new URL(siteUrl()),
  openGraph: {
    title: "Hirewise Connect",
    description: "Hire verified virtual assistants, not résumés.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the inline script sets data-theme on <html> before React hydrates.
    <html lang="en" className={`${inter.variable} ${grotesk.variable} ${instrument.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh flex flex-col">{children}</body>
    </html>
  );
}
