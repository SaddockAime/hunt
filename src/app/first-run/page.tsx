import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BrandMark } from "@/components/brand-mark";
import { firstRunTokenMatches, MIN_PASSWORD_LENGTH, passwordIsSet } from "@/lib/auth/password-store";

import { FirstRunForm } from "./first-run-form";

export const metadata: Metadata = { title: "Welcome to hunt" };

/**
 * hunt: the first run, while no password is set. With the one-time link
 * (hunt.sh opens it; the server prints it at startup) it asks for the
 * password; without it, it says where to find the link.
 */
export default async function FirstRunPage({ searchParams }: PageProps<"/first-run">) {
  if (passwordIsSet()) redirect("/login");
  const { token } = await searchParams;
  const valid = typeof token === "string" && firstRunTokenMatches(token);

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
        {valid ? (
          <FirstRunForm token={token} minLength={MIN_PASSWORD_LENGTH} />
        ) : (
          <div className="flex flex-col gap-3 text-sm leading-[1.6] text-pretty">
            <h1 className="font-serif text-[28px] leading-[1.15] tracking-[-0.01em]">Almost there</h1>
            <p>
              To keep anyone else from choosing your password, this page needs the one-time setup link. <code className="font-mono text-label">./hunt.sh</code> opens it
              for you.
            </p>
            <p className="text-muted">
              Started hunt another way? The link is in the server&apos;s log: run <code className="font-mono text-label">docker compose logs app</code> and look for the
              line starting with &ldquo;First run&rdquo;.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
