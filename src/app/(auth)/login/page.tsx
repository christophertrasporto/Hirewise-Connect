import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { getCurrentAuth, HOME_PATH } from "@/server/auth/require-actor";

export const metadata: Metadata = { title: "Log in", description: "Sign in to Hirewise Connect." };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; verified?: string; reset?: string }> }) {
  if (await getCurrentAuth()) redirect(HOME_PATH);
  const sp = await searchParams;
  return (
    <AuthShell>
      <LoginForm flash={{ error: sp.error, verified: sp.verified === "1", reset: sp.reset === "1" }} />
    </AuthShell>
  );
}
