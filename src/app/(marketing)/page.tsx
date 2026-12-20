import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Award, BookOpen, Building2, CheckCircle2, GraduationCap, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CatalogGrid } from "@/components/academy-public/CatalogCard";
import { ReferralCapture } from "@/components/marketing/ReferralCapture";
import { cachedCatalog } from "@/app/public-academy-cache";
import { DEFAULT_CATALOG_QUERY } from "@/lib/public-catalog";

/** The course list is read on each visit (through the shared catalog cache), so new courses show without a rebuild. */
export const dynamic = "force-dynamic";

/** The home page canonical, so the vercel.app address and query-string variants count as this page. */
export const metadata: Metadata = { alternates: { canonical: "/" } };

const startPath = [
  { step: "1", title: "Freelancer Foundation", text: "The first course for everyone who joins, agents trained through an agency included." },
  { step: "2", title: "Cold Calling", text: "The next course in the path, built on the Hirewise cold calling framework." },
  { step: "3", title: "Pick your specialty", text: "Appointment setting, customer service, lead generation and more, from Hirewise coaches." },
];

const agencySteps = [
  { icon: <Building2 className="h-5 w-5" />, title: "Register your agency", text: "Tell us about your agency. Hirewise approves it and opens your agency workspace." },
  { icon: <Users className="h-5 w-5" />, title: "Buy training seats", text: "Choose a course in Training and buy one seat for each agent you want trained." },
  { icon: <Award className="h-5 w-5" />, title: "Assign and track", text: "Give each agent a seat. Their progress and certificates show in your workspace." },
];

export default async function HomePage() {
  const catalog = await cachedCatalog(DEFAULT_CATALOG_QUERY, false);
  const courses = catalog.cards.slice(0, 6);

  return (
    <>
      <ReferralCapture />

      <section className="border-b border-ink-100 bg-white">
        <div className="container-x py-16 lg:py-24">
          <div className="max-w-3xl">
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-brand-600">Hirewise Connect</p>
            <h1 className="mt-4 text-[2.4rem] font-extrabold leading-[1.05] tracking-[-0.02em] text-ink-900 sm:text-[3.2rem]">
              Courses for virtual assistants, taught by coaches who do the work.
            </h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-ink-500">
              Learn cold calling, appointment setting and the other skills clients pay VAs for. Agencies can buy seats and have their agents trained by Hirewise coaches.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button href="/academy" size="lg">
                Browse courses <ArrowRight className="h-4 w-4" />
              </Button>
              <Button href="#agencies" variant="outline" size="lg">
                Train your agents
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 lg:py-20">
        <div className="container-x">
          <h2 className="text-[1.75rem] font-bold tracking-[-0.01em] text-ink-900">Start here</h2>
          <p className="mt-2 max-w-xl text-[15px] text-ink-500">Every new freelancer follows the same first steps.</p>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {startPath.map((s) => (
              <li key={s.step} className="rounded-[14px] border border-ink-100 bg-white p-6">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-[14px] font-bold text-brand-600">{s.step}</span>
                <p className="mt-4 text-[16px] font-semibold text-ink-900">{s.title}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-ink-500">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-y border-ink-100 bg-white py-16 lg:py-20">
        <div className="container-x">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-[1.75rem] font-bold tracking-[-0.01em] text-ink-900">Courses</h2>
              <p className="mt-2 max-w-xl text-[15px] text-ink-500">From Hirewise and independent coaches. Watch a free preview before you buy.</p>
            </div>
            <Link href="/academy" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-brand-600 hover:text-brand-700">
              See all courses <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-8">
            {courses.length === 0 ? (
              <p className="rounded-[14px] border border-dashed border-ink-200 p-8 text-center text-[14px] text-ink-500">Courses are on their way. Check back soon.</p>
            ) : (
              <CatalogGrid courses={courses} />
            )}
          </div>
        </div>
      </section>

      <section id="agencies" className="scroll-mt-20 py-16 lg:py-20">
        <div className="container-x grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-brand-600">For agencies</p>
            <h2 className="mt-3 text-[1.75rem] font-bold tracking-[-0.01em] text-ink-900">Have your agents trained for you</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-500">
              Running a one-person agency? Buy training seats and Hirewise coaches train your agents, starting with Freelancer Foundation and Cold Calling.
            </p>
            <ul className="mt-6 space-y-2.5 text-[14px] text-ink-600">
              {["One seat per agent, per course", "Progress and certificates in one place", "Certificates added to each agent's profile"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success-600" /> {t}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button href="/register/agency" size="lg">
                Register your agency <ArrowRight className="h-4 w-4" />
              </Button>
              <Button href="/contact" variant="outline" size="lg">
                Ask a question
              </Button>
            </div>
          </div>
          <ol className="space-y-4">
            {agencySteps.map((s, i) => (
              <li key={s.title} className="flex gap-4 rounded-[14px] border border-ink-100 bg-white p-5">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-ink-900 text-white">{s.icon}</span>
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-400">Step {i + 1}</p>
                  <p className="mt-0.5 text-[16px] font-semibold text-ink-900">{s.title}</p>
                  <p className="mt-1 text-[14px] leading-relaxed text-ink-500">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t border-ink-100 bg-white py-16 lg:py-20">
        <div className="container-x grid gap-6 md:grid-cols-2">
          <div className="rounded-[14px] border border-ink-100 p-7">
            <GraduationCap className="h-6 w-6 text-brand-600" />
            <h2 className="mt-4 text-[1.35rem] font-bold text-ink-900">For freelancers</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-500">Create a free account, take Freelancer Foundation, and add each certificate you earn to your profile.</p>
            <div className="mt-6">
              <Button href="/register?as=talent">Create your account</Button>
            </div>
          </div>
          <div className="rounded-[14px] border border-ink-100 p-7">
            <BookOpen className="h-6 w-6 text-brand-600" />
            <h2 className="mt-4 text-[1.35rem] font-bold text-ink-900">For coaches</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-500">Teach what you know. Build a course, set your price, and sell it to VAs and agencies on Hirewise Connect.</p>
            <div className="mt-6">
              <Button href="/contact" variant="outline">
                Become a coach
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
