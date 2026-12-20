import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { passwordIsSet } from "@/lib/auth/password-store";
import { getSession } from "@/lib/auth/session";
import { COLOR_SCHEME_COOKIE, parseColorScheme } from "@/lib/ui-preferences";
import { whereHuntRuns } from "@/lib/where-hunt-runs";

import { HomeView } from "./home-view";

// A private copy: nobody needs to find it in a search.
export const metadata: Metadata = { title: "Welcome", robots: { index: false, follow: false } };

/**
 * hunt's front door (proxy.ts shows it at "/" for signed-out visitors): what hunt is, in a few lines, for anyone who
 * opens this copy before signing in or setting it up. It reads nothing of
 * the owner's; signed in, there's nothing to say, so it goes to the dashboard.
 */
export default async function HomePage() {
  if (await getSession()) redirect("/");
  return <HomeView where={whereHuntRuns((await headers()).get("host"))} passwordSet={passwordIsSet()} colorScheme={parseColorScheme((await cookies()).get(COLOR_SCHEME_COOKIE)?.value)} />;
}
