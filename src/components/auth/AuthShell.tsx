import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import type { ReactNode } from "react";

/** The path every freelancer follows, shown as the Academy's numbered tiles. */
const steps = ["Freelancer Foundation", "Cold Calling course", "Pass the exam", "Get certified"];

/** Sign-in and sign-up frame in the Hirewise Academy style: flat dark-green panel on the left, the form in a white card on the right. */
export function AuthShell({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <aside className="hidden bg-ink-900 p-16 text-white lg:flex lg:flex-col lg:justify-between">
        <div>
          <Logo inverted />
        </div>

        <div className="max-w-xl">
          <h2 className="text-[3rem] font-bold leading-[1.1] text-white">Learn the skills. Pass the exam. Get certified.</h2>
          <p className="mt-6 max-w-lg text-[18px] leading-relaxed text-ink-200">
            Every freelancer starts with Freelancer Foundation, then Cold Calling, then the courses for the work they
            want. Agencies sign in here to train their agents.
          </p>
          {aside}
        </div>

        <div>
          <ol className="grid grid-cols-2 gap-3">
            {steps.map((step, i) => (
              <li key={step} className="flex items-center gap-3 rounded-[10px] bg-ink-800/50 px-4 py-4 text-[15px] font-medium text-ink-200">
                <span className="font-display text-[18px] font-bold text-gold-500">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          <p className="mt-6 text-[13px] text-ink-300">
            Talent on Hirewise Connect is represented through Hirewise. See our{" "}
            <Link href="/legal/terms" className="text-ink-200 underline-offset-4 hover:underline">
              Non-Circumvention Policy
            </Link>
            .
          </p>
        </div>
      </aside>

      <div className="relative flex flex-col bg-app">
        <div className="container-x flex h-[72px] items-center justify-between lg:hidden">
          <Logo />
          <ThemeToggle />
        </div>
        <div className="absolute top-5 right-6 hidden items-center gap-3 lg:flex">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-500 transition-colors hover:text-ink-900"
          >
            <ArrowLeft className="h-4 w-4" /> Back to site
          </Link>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
          <div className="w-full max-w-fit rounded-[14px] border border-ink-100 bg-white p-6 sm:p-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
