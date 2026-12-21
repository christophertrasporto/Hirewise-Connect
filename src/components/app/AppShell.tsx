"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Menu, X, LogOut, Bell } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { cn } from "@/lib/cn";

export type NavItem = { href: string; label: string; icon: ReactNode };

/** "app" is the flat page for talent, clients and agencies; "staff" is the slightly denser one for the console. Both are plain, in the style of the Hirewise Academy. */
export type ShellTone = "app" | "staff";

/** Two letters for the sidebar avatar, from the email's local part ("jose.reyes@" gives "JR"). */
function initialsFor(email: string): string {
  const parts = email.split("@")[0].split(/[._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

export function AppShell({ nav, email, roleLabel, unread, tone = "app", onLogout, children }: { nav: NavItem[]; email: string; roleLabel: string; unread: number; tone?: ShellTone; onLogout: () => Promise<void>; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const links = (
    <nav className="flex flex-col gap-1" aria-label="Application">
      {nav.map((item) => {
        const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href));
        return (
          <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={cn("flex min-h-[40px] items-center gap-3 rounded-[10px] px-3 py-2 text-[14px] font-medium transition", active ? "bg-ink-800 text-white" : "text-ink-200 hover:bg-ink-800/60 hover:text-white")}>
            <span className={cn("[&>svg]:h-4 [&>svg]:w-4", active ? "text-gold-500" : "text-ink-300")}>{item.icon}</span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className={cn("flex min-h-dvh", tone === "staff" ? "bg-staff" : "bg-app")}>
      <aside className="sticky top-0 hidden h-dvh w-[240px] shrink-0 flex-col bg-ink-900 p-4 lg:flex">
        <div className="px-2 pt-1">
          <Logo inverted />
        </div>
        <div className="mt-8 flex-1 overflow-y-auto">{links}</div>
        <div className="mt-4 rounded-[12px] bg-ink-800/50 p-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-500 text-[13px] font-bold text-ink-900">{initialsFor(email)}</span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-bold text-white">{email}</p>
              <p className="truncate text-[12px] text-ink-300">{roleLabel}</p>
            </div>
          </div>
          <form action={onLogout} className="mt-3">
            <button type="submit" className="inline-flex w-full items-center justify-center gap-1.5 rounded-[10px] border border-ink-800 py-1.5 text-[12px] font-semibold text-ink-200 hover:bg-ink-800">
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className={cn("sticky top-0 z-30 flex h-[64px] items-center justify-between border-b border-ink-100 px-4 sm:px-6 lg:justify-end lg:border-transparent", tone === "staff" ? "bg-staff" : "bg-app")}>
          <div className="flex items-center gap-2 lg:hidden">
            <button type="button" onClick={() => setOpen((v) => !v)} aria-label="Toggle navigation" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-ink-100">
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Logo />
          </div>
          <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link href="/notifications" className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100" aria-label={`Notifications, ${unread} unread`}>
            <Bell className="h-5 w-5" />
            {unread > 0 && <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
          </Link>
          </div>
        </header>
        {open && (
          <div className="border-b border-ink-800 bg-ink-900 p-4 lg:hidden">
            {links}
            <form action={onLogout} className="mt-3 px-3">
              <button type="submit" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-300">
                <LogOut className="h-3.5 w-3.5" /> Sign out ({email})
              </button>
            </form>
          </div>
        )}
        <main className={cn("flex-1 px-4 sm:px-6 lg:px-10", tone === "staff" ? "py-6 lg:py-8" : "py-8 lg:py-10")}>
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
