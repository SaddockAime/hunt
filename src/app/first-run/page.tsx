import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AuthFrame } from "@/components/auth-frame";
import { OwnerCodeForm } from "@/components/owner-code-form";
import { CODE_FILE, makeCode } from "@/lib/auth/owner-code";
import { MIN_PASSWORD_LENGTH, passwordIsSet } from "@/lib/auth/password-store";
import { installCommands, installKind } from "@/lib/install-kind";
import { WHERE_TAGLINE, whereHuntRuns } from "@/lib/where-hunt-runs";

export const metadata: Metadata = { title: "Choose your password" };

/**
 * hunt: the first run, while no password is set. It asks for the setup code
 * from hunt's data folder (owner-code.ts) with the password; ./hunt.sh opens
 * it with the code filled in.
 */
export default async function FirstRunPage({ searchParams }: PageProps<"/first-run">) {
  if (passwordIsSet()) redirect("/login");
  const { code } = await searchParams;
  // There's always one to find: start-up makes it, but the folder may have been emptied since.
  makeCode("setup");

  return (
    <AuthFrame>
      <div className="flex w-full max-w-[420px] flex-col gap-8">
        <p className="font-serif text-[22px] leading-[1.3] tracking-[-0.01em] text-balance">{WHERE_TAGLINE[whereHuntRuns((await headers()).get("host"))]}</p>
        <OwnerCodeForm
          purpose="setup"
          fileName={CODE_FILE.setup}
          command={installCommands(installKind())?.showCode?.setup ?? null}
          minLength={MIN_PASSWORD_LENGTH}
          initialCode={typeof code === "string" ? code.slice(0, 16) : ""}
        />
      </div>
    </AuthFrame>
  );
}
