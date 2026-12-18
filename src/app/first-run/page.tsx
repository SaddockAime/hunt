import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BrandMark } from "@/components/brand-mark";
import { OwnerCodeForm } from "@/components/owner-code-form";
import { CODE_FILE, makeCode } from "@/lib/auth/owner-code";
import { MIN_PASSWORD_LENGTH, passwordIsSet } from "@/lib/auth/password-store";
import { installCommands, installKind } from "@/lib/install-kind";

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
    <main className="flex min-h-screen items-center justify-center bg-surface px-8 py-12">
      <div className="flex w-full max-w-[420px] flex-col gap-8">
        <div className="flex flex-col items-start gap-2">
          <BrandMark className="size-10" />
          <div className="flex flex-col">
            <div className="font-serif text-[30px] font-medium tracking-[-0.01em]">hunt</div>
            <div className="text-sm text-muted">Your job search, on your own computer</div>
          </div>
        </div>
        <OwnerCodeForm
          purpose="setup"
          fileName={CODE_FILE.setup}
          command={installCommands(installKind())?.showCode?.setup ?? null}
          minLength={MIN_PASSWORD_LENGTH}
          initialCode={typeof code === "string" ? code.slice(0, 16) : ""}
        />
      </div>
    </main>
  );
}
