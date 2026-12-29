import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { AccountForm } from "@/components/account-form";
import { AuthFrame } from "@/components/auth-frame";
import { resetAccount } from "@/lib/auth/password-reset";
import { WHERE_TAGLINE, whereHuntRuns } from "@/lib/where-hunt-runs";

import { askForResetLink, chooseNewPassword } from "./actions";

export const metadata: Metadata = { title: "Forgot your password?" };

/** "Forgot your password?": asks for the email, and with the mailed link's token chooses the new one. */
export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  const account = typeof token === "string" ? await resetAccount(token) : null;

  return (
    <AuthFrame>
      <div className="flex w-full max-w-[420px] flex-col gap-8">
        <p className="font-serif text-[22px] leading-[1.3] tracking-[-0.01em] text-balance">{WHERE_TAGLINE[whereHuntRuns((await headers()).get("host"))]}</p>
        {typeof token === "string" && account ? (
          <AccountForm
            title="Choose a new password"
            intro={<p>For {account.email}. Two-step sign-in is turned off with it; turn it on again in Settings → Sign-in.</p>}
            fields={[
              { name: "password", label: "New password", type: "password", autoComplete: "new-password" },
              { name: "confirm", label: "The same password again", type: "password", autoComplete: "new-password" },
            ]}
            submit="Save and sign in"
            hidden={{ token }}
            action={chooseNewPassword}
          />
        ) : (
          <AccountForm
            title="Forgot your password?"
            intro={<p>{typeof token === "string" ? "That link was used already or is too old. Ask for a new one." : "Enter your email and hunt sends a link to choose a new one."}</p>}
            fields={[{ name: "email", label: "Your email", type: "email", autoComplete: "username" }]}
            submit="Send the link"
            action={askForResetLink}
          />
        )}
        <Link href="/login" className="self-start text-label text-muted underline underline-offset-3 hover:text-ink">
          Back to sign in
        </Link>
      </div>
    </AuthFrame>
  );
}
