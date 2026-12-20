import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthFrame } from "@/components/auth-frame";
import { safeNextPath } from "@/lib/auth/next-path";
import { passwordIsSet } from "@/lib/auth/password-store";
import { twoStepIsOn } from "@/lib/auth/two-step-store";
import { getSession } from "@/lib/auth/session";
import { isDesktopApp } from "@/lib/desktop";
import { isDesktopClient } from "@/lib/desktop-client";
import { WHERE_TAGLINE, whereHuntRuns } from "@/lib/where-hunt-runs";

import { DesktopBrowserWait } from "./desktop-browser-wait";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/** Password-only sign-in, outside the app shell (PRD AUTH-1, AUTH-8). */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSession()) redirect("/");
  // hunt: no password yet, so there's nothing to sign in with: choose one first.
  if (!isDesktopApp() && !passwordIsSet()) redirect("/first-run");
  const { next, link } = await searchParams;
  // On this computer, in the desktop app, there's no password: the app signs a browser in (#365).
  const desktop = isDesktopApp();

  const tagline = WHERE_TAGLINE[whereHuntRuns((await headers()).get("host"))];
  return (
    <AuthFrame>
      <div className="flex w-full max-w-[400px] flex-col gap-8">
        <p className="font-serif text-[22px] leading-[1.3] tracking-[-0.01em] text-balance">{tagline}</p>
        {desktop ? (
          <DesktopBrowserWait next={safeNextPath(typeof next === "string" ? next : null)} expired={link === "expired"} />
        ) : (
          <>
            <LoginForm next={typeof next === "string" ? next : undefined} keepsSession={isDesktopClient((await headers()).get("user-agent"))} twoStep={twoStepIsOn()} />
            <div className="flex flex-col gap-2 text-meta leading-[1.6] text-pretty text-muted">
              <Link href="/reset-password" className="self-start underline underline-offset-3 hover:text-ink">
                Forgot your password?
              </Link>
              {twoStepIsOn() && <p>Lost your phone? Use a recovery code instead of the 6-digit code.</p>}
            </div>
          </>
        )}
      </div>
    </AuthFrame>
  );
}
