import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/brand-mark";
import { ColorSchemeButton } from "@/components/color-scheme-button";
import { buttonClassName } from "@/components/ui/button";
import { isDesktopApp } from "@/lib/desktop";
import { COLOR_SCHEME_COOKIE, parseColorScheme } from "@/lib/ui-preferences";

/**
 * hunt: the frame of the pages outside the app (sign-in, first run, Forgot
 * your password), laid out like the front door (app/home): the same header,
 * on the same width, with the name and mark at the left, which lead back to
 * it, and the light/dark switch and "About hunt" at the right. The form sits
 * under the name; on a wide screen the mark fills the other half, on a warm
 * wash. The desktop app has no front door to go back to.
 */
export async function AuthFrame({ children }: { children: ReactNode }) {
  const scheme = parseColorScheme((await cookies()).get(COLOR_SCHEME_COOKIE)?.value);
  const home = !isDesktopApp();
  const name = (
    <>
      <BrandMark className="size-8" />
      <span className="font-serif text-[22px] font-medium tracking-[-0.01em]">hunt</span>
    </>
  );
  return (
    <div className="relative flex min-h-screen flex-col bg-surface text-ink">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 bg-[linear-gradient(to_left,color-mix(in_srgb,var(--color-ink)_9%,transparent)_0%,transparent_65%)] min-[960px]:block"
      />
      <header className="relative mx-auto flex w-full max-w-[1120px] items-center gap-3 px-6 py-5 sm:px-8">
        {home ? (
          <Link href="/" aria-label="hunt, back to the start" className="flex items-center gap-3 rounded-control">
            {name}
          </Link>
        ) : (
          <span className="flex items-center gap-3">{name}</span>
        )}
        <span className="ml-auto flex items-center gap-2">
          <ColorSchemeButton serverScheme={scheme} />
          {home && (
            <Link href="/" className={buttonClassName("secondary", "md")}>
              About hunt
            </Link>
          )}
        </span>
      </header>
      <main className="relative mx-auto grid w-full max-w-[1120px] flex-1 px-6 pb-16 sm:px-8 min-[960px]:grid-cols-2">
        <div className="flex items-center py-10">{children}</div>
        <div aria-hidden="true" className="hidden min-[960px]:grid min-[960px]:place-items-center">
          <BrandMark className="size-40 rounded-[36px] opacity-90 shadow-dialog" />
        </div>
      </main>
    </div>
  );
}
