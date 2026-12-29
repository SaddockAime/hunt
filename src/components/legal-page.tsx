import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/brand-mark";
import { ColorSchemeButton } from "@/components/color-scheme-button";
import { REPOSITORY_URL } from "@/lib/releases";
import { COLOR_SCHEME_COOKIE, parseColorScheme } from "@/lib/ui-preferences";

/** The frame of Privacy and Terms: readable signed in or out. */
export async function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  const scheme = parseColorScheme((await cookies()).get(COLOR_SCHEME_COOKIE)?.value);
  return (
    <div className="min-h-screen bg-surface text-ink">
      <header className="mx-auto flex w-full max-w-[720px] items-center gap-3 px-6 py-5">
        <Link href="/" aria-label="hunt, back to the start" className="flex items-center gap-3 rounded-control">
          <BrandMark className="size-8" />
          <span className="font-serif text-[22px] font-medium tracking-[-0.01em]">hunt</span>
        </Link>
        <span className="ml-auto">
          <ColorSchemeButton serverScheme={scheme} />
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-8 px-6 pt-6 pb-16">
        <div className="flex flex-col gap-3">
          <h1 className="font-serif text-[36px] leading-[1.1] font-normal tracking-[-0.02em]">{title}</h1>
          <p className="text-[17px] leading-[1.6] text-pretty text-muted">{intro}</p>
        </div>
        {children}
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[720px] flex-wrap gap-x-6 gap-y-2 px-6 py-6 text-meta text-muted">
          <Link href="/privacy" className="underline underline-offset-3 hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="underline underline-offset-3 hover:text-ink">
            Terms
          </Link>
          <a href={REPOSITORY_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-ink">
            Source code
          </a>
        </div>
      </footer>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 text-field leading-[1.65] text-pretty [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5">
      <h2 className="font-serif text-[22px] leading-[1.2] font-medium tracking-[-0.01em]">{title}</h2>
      {children}
    </section>
  );
}
