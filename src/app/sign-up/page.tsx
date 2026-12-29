import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountForm } from "@/components/account-form";
import { AuthFrame } from "@/components/auth-frame";
import { getSession } from "@/lib/auth/session";
import { hasAccounts } from "@/lib/auth/users";
import { loadInstallSettings } from "@/lib/settings-data";
import { WHERE_TAGLINE, whereHuntRuns } from "@/lib/where-hunt-runs";

import { signUp } from "./actions";

export const metadata: Metadata = { title: "Create an account" };

/** A new account, with an invite code until whoever runs hunt opens sign-up. */
export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  if (await getSession()) redirect("/");
  if (!(await hasAccounts())) redirect("/first-run");
  const { signUpOpen } = await loadInstallSettings();
  const { invite } = await searchParams;

  return (
    <AuthFrame>
      <div className="flex w-full max-w-[420px] flex-col gap-8">
        <p className="font-serif text-[22px] leading-[1.3] tracking-[-0.01em] text-balance">{WHERE_TAGLINE[whereHuntRuns((await headers()).get("host"))]}</p>
        <AccountForm
          title="Create an account"
          fields={[
            ...(signUpOpen ? [] : [{ name: "invite", label: "Invite code", autoComplete: "off", initial: typeof invite === "string" ? invite.slice(0, 64) : "" }]),
            { name: "email", label: "Your email", type: "email" as const, autoComplete: "username" },
            { name: "password", label: "Password", type: "password" as const, autoComplete: "new-password" },
            { name: "confirm", label: "The same password again", type: "password" as const, autoComplete: "new-password" },
          ]}
          submit="Create the account"
          action={signUp}
        />
        <p className="text-label text-muted">
          By creating an account you agree to the{" "}
          <Link href="/terms" className="underline underline-offset-3 hover:text-ink">
            Terms
          </Link>
          .{" "}
          <Link href="/privacy" className="underline underline-offset-3 hover:text-ink">
            What hunt keeps about you
          </Link>
          .
        </p>
        <Link href="/login" className="self-start text-label text-muted underline underline-offset-3 hover:text-ink">
          Have an account? Sign in
        </Link>
      </div>
    </AuthFrame>
  );
}
