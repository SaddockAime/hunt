import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthFrame } from "@/components/auth-frame";
import { OwnerCodeForm } from "@/components/owner-code-form";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password-store";
import { CODE_FILE, RESET_CODE_MINUTES } from "@/lib/auth/owner-code";
import { getSession } from "@/lib/auth/session";
import { twoStepIsOn } from "@/lib/auth/two-step-store";
import { isDesktopApp } from "@/lib/desktop";
import { env } from "@/lib/env";
import { installCommands, installKind } from "@/lib/install-kind";
import { WHERE_TAGLINE, whereHuntRuns } from "@/lib/where-hunt-runs";

export const metadata: Metadata = { title: "Forgot your password?" };

/**
 * hunt: "Forgot your password?". hunt writes a one-time code to its data
 * folder, and the code chooses a new password (owner-code.ts).
 */
export default async function ResetPasswordPage() {
  if (await getSession()) redirect("/");
  if (isDesktopApp()) redirect("/login");
  const command = installCommands(installKind())?.showCode?.reset ?? null;

  return (
    <AuthFrame>
      <div className="flex w-full max-w-[420px] flex-col gap-8">
        <p className="font-serif text-[22px] leading-[1.3] tracking-[-0.01em] text-balance">{WHERE_TAGLINE[whereHuntRuns((await headers()).get("host"))]}</p>
        {env.DOSSIER_PASSWORD ? (
          <div className="flex flex-col gap-3 text-sm leading-[1.6] text-pretty">
            <h1 className="font-serif text-[28px] leading-[1.15] tracking-[-0.01em]">Forgot your password?</h1>
            <p>
              This password is set with <code className="font-mono text-label">DOSSIER_PASSWORD</code> in hunt&apos;s settings file. Remove that line, or
              put a new hash there, and restart hunt.
            </p>
          </div>
        ) : (
          <OwnerCodeForm purpose="reset" fileName={CODE_FILE.reset} command={command} minutes={RESET_CODE_MINUTES} minLength={MIN_PASSWORD_LENGTH} twoStepOn={twoStepIsOn()} />
        )}
        <Link href="/login" className="self-start text-label text-muted underline underline-offset-3 hover:text-ink">
          Back to sign in
        </Link>
      </div>
    </AuthFrame>
  );
}
