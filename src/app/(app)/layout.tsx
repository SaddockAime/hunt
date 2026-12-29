import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { countApplyQueue } from "@/lib/apply-queue";
import { countAgentQueue } from "@/lib/agent/view";
import { sidebarStatuses } from "@/lib/applications-list";
import { verifySession } from "@/lib/auth/session";
import { runAs } from "@/lib/current-user";
import { loadProfileName } from "@/lib/profile-data";
import { loadSidebarProfiles } from "@/lib/profiles";
import { prisma } from "@/lib/prisma";
import { loadSettings } from "@/lib/settings-data";
import { opensSetupGuide } from "@/lib/setup-guide";
import {
  APPLICATION_SIDEBAR_COOKIE,
  COLOR_SCHEME_COOKIE,
  parseApplicationSidebarCollapsed,
  parseColorScheme,
  parseOpen,
  parseSidebarCollapsed,
  PROFILES_COOKIE,
  SIDEBAR_COOKIE,
  STATUSES_COOKIE,
} from "@/lib/ui-preferences";
import { rememberBrowserTimeZone, userTimeZone } from "@/lib/time-zone";
import { appVersion } from "@/lib/version";

import { Sidebar } from "./sidebar";

/**
 * The signed-in shell: sidebar on the left, the screen on the right. Routes
 * outside the (app) group, such as /login, render without it. Every page
 * inside needs a session.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Proxy already redirects signed-out visitors; this is the check next to the data.
  const { userId } = await verifySession();
  // The browser's zone, for the job agent's runs, which happen without a request.
  const zone = await userTimeZone();
  after(() => runAs(userId, () => rememberBrowserTimeZone(zone)));
  const [name, settings, jar] = await Promise.all([loadProfileName(), loadSettings(), cookies()]);
  // A fresh install starts with the setup guide, once (E21).
  if (settings.setupGuide === null && opensSetupGuide({ guide: null, name, applications: await prisma.application.count() })) redirect("/welcome");
  const userName = name.trim() || "New user";
  // The job agent's finds and drafts (E16-6).
  const [agent, toApply, byStatus, profiles] = await Promise.all([
    countAgentQueue().catch(() => 0),
    // hunt: approved drafts waiting to go out, on To apply.
    countApplyQueue().catch(() => 0),
    // The statuses under Applications (E27-4): archived ones and agent drafts awaiting review don't count.
    prisma.application.groupBy({ by: ["status"], where: { archivedAt: null, awaitingReview: false }, _count: { _all: true } }),
    // Each profile with its strength (E27-5).
    loadSidebarProfiles(),
  ]);
  const statusCounts = new Map(byStatus.map((group) => [group.status, group._count._all]));

  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        className="fixed top-3 left-3 z-50 -translate-y-[200%] rounded-control bg-primary px-4 py-2.5 text-sm font-medium text-on-primary hover:text-on-primary focus:translate-y-0"
      >
        Skip to content
      </a>
      <Sidebar
        userName={userName}
        currentVersion={appVersion}
        collapsed={parseSidebarCollapsed(jar.get(SIDEBAR_COOKIE)?.value)}
        applicationCollapsed={parseApplicationSidebarCollapsed(jar.get(APPLICATION_SIDEBAR_COOKIE)?.value)}
        counts={{ ...(agent > 0 ? { "/jobs": agent } : {}), ...(toApply > 0 ? { "/applications": toApply } : {}) }}
        applications={{
          total: [...statusCounts.values()].reduce((sum, count) => sum + count, 0),
          statuses: sidebarStatuses(statusCounts),
          open: parseOpen(jar.get(STATUSES_COOKIE)?.value),
        }}
        profiles={{ profiles, openId: settings.openProfileId ?? "", expanded: parseOpen(jar.get(PROFILES_COOKIE)?.value) }}
        colorScheme={parseColorScheme(jar.get(COLOR_SCHEME_COOKIE)?.value)}
      />
      {/* The screen sits in a white panel inset from the shell. Each screen
          starts with its page bar (PageHeader or PageBar), which draws the
          panel's top edge and stays in view. */}
      {/* hunt: on a narrow screen, room at the bottom for the tab bar (sidebar-frame.tsx). */}
      <div className="flex min-w-0 flex-1 flex-col bg-paper px-2 pb-2 max-lg:px-0 max-lg:pb-[calc(56px+env(safe-area-inset-bottom))]">
        <main
          id="main"
          tabIndex={-1}
          className="relative flex min-w-0 flex-1 flex-col rounded-b-panel border border-t-0 border-line-card bg-surface focus:outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
