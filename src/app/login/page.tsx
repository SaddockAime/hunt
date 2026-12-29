import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthFrame } from "@/components/auth-frame";
import { getSession } from "@/lib/auth/session";
import { hasAccounts } from "@/lib/auth/users";
import { loadInstallSettings } from "@/lib/settings-data";
import { WHERE_TAGLINE, whereHuntRuns } from "@/lib/where-hunt-runs";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/** Email and password sign-in, outside the app shell (PRD AUTH-1, AUTH-8). */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSession()) redirect("/");
  // No account yet, so there's nothing to sign in to: make the first one.
  if (!(await hasAccounts())) redirect("/first-run");
  const { next } = await searchParams;
  const { signUpOpen } = await loadInstallSettings();

  const tagline = WHERE_TAGLINE[whereHuntRuns((await headers()).get("host"))];
  return (
    <AuthFrame>
      <div className="flex w-full max-w-[400px] flex-col gap-8">
        <p className="font-serif text-[22px] leading-[1.3] tracking-[-0.01em] text-balance">{tagline}</p>
        <LoginForm next={typeof next === "string" ? next : undefined} />
        <div className="flex flex-col gap-2 text-meta leading-[1.6] text-pretty text-muted">
          <Link href="/reset-password" className="self-start underline underline-offset-3 hover:text-ink">
            Forgot your password?
          </Link>
          <Link href="/sign-up" className="self-start underline underline-offset-3 hover:text-ink">
            {signUpOpen ? "Create an account" : "Have an invite code? Create an account"}
          </Link>
        </div>
      </div>
    </AuthFrame>
  );
}
