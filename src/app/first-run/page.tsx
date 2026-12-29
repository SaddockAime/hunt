import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AccountForm } from "@/components/account-form";
import { AuthFrame } from "@/components/auth-frame";
import { Commands } from "@/components/commands";
import { CODE_FILE, makeCode } from "@/lib/auth/owner-code";
import { hasAccounts } from "@/lib/auth/users";
import { installCommands, installKind } from "@/lib/install-kind";
import { WHERE_TAGLINE, whereHuntRuns } from "@/lib/where-hunt-runs";

import { makeFirstAccount } from "./actions";

export const metadata: Metadata = { title: "Make the first account" };

/**
 * The first run, while there's no account. It asks for the setup code from
 * hunt's data folder (owner-code.ts); ./hunt.sh opens it with the code filled
 * in.
 */
export default async function FirstRunPage({ searchParams }: PageProps<"/first-run">) {
  if (await hasAccounts()) redirect("/login");
  const { code } = await searchParams;
  const filled = typeof code === "string" ? code.slice(0, 16) : "";
  // There's always one to find: start-up makes it, but the folder may have been emptied since.
  makeCode();
  const command = installCommands(installKind()).showCode;

  return (
    <AuthFrame>
      <div className="flex w-full max-w-[420px] flex-col gap-8">
        <p className="font-serif text-[22px] leading-[1.3] tracking-[-0.01em] text-balance">{WHERE_TAGLINE[whereHuntRuns((await headers()).get("host"))]}</p>
        <AccountForm
          title="Make the first account"
          intro={
            filled ? (
              <p>The setup code is filled in already. This account runs this copy of hunt.</p>
            ) : (
              <div className="flex flex-col gap-2">
                <p>
                  This account runs this copy of hunt. To show the copy is yours, enter its setup code: it&apos;s in the server&apos;s log, and in the file{" "}
                  <code className="font-mono text-label">{CODE_FILE}</code> in hunt&apos;s data folder.
                </p>
                {command && <Commands label="Show the setup code" lines={[command]} />}
              </div>
            )
          }
          fields={[
            { name: "code", label: "Setup code", autoComplete: "one-time-code", initial: filled },
            { name: "email", label: "Your email", type: "email", autoComplete: "username" },
            { name: "password", label: "Password", type: "password", autoComplete: "new-password" },
            { name: "confirm", label: "The same password again", type: "password", autoComplete: "new-password" },
          ]}
          submit="Make the account"
          action={makeFirstAccount}
        />
      </div>
    </AuthFrame>
  );
}
