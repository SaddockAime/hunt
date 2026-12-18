import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { BrandMark } from "@/components/brand-mark";
import { safeNextPath } from "@/lib/auth/next-path";
import { passwordIsSet } from "@/lib/auth/password-store";
import { twoStepIsOn } from "@/lib/auth/two-step-store";
import { getSession } from "@/lib/auth/session";
import { isDesktopApp } from "@/lib/desktop";
import { isDesktopClient } from "@/lib/desktop-client";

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

  return (
    // The form on the panel's colour, a warm wash on the right.
    <main className="grid min-h-screen bg-surface min-[960px]:grid-cols-2">
      <div className="flex items-center justify-center px-8 py-12">
      <div className="flex w-full max-w-[400px] flex-col gap-8">
        <div className="flex flex-col items-start gap-2">
          <BrandMark className="size-10" />
          <div className="flex flex-col">
            <div className="font-serif text-[30px] font-medium tracking-[-0.01em]">hunt</div>
            <div className="text-sm text-muted">Your job search, on your own computer</div>
          </div>
        </div>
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
      </div>
      <div
        aria-hidden="true"
        className="hidden bg-[linear-gradient(to_left,color-mix(in_srgb,var(--color-ink)_9%,transparent)_0%,transparent_65%)] min-[960px]:grid min-[960px]:place-items-center"
      >
        <BrandMark className="size-40 opacity-90 shadow-dialog rounded-[36px]" />
      </div>
    </main>
  );
}
