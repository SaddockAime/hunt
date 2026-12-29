import "server-only";

import { isAiConfigured } from "@/lib/ai/config";
import { getSession } from "@/lib/auth/session";
import { enabledPortals, loadJobSearchConfig } from "@/lib/job-search/config";
import { prisma } from "@/lib/prisma";
import type { SettingsData } from "@/lib/settings";

import { getStarted } from "./get-started";

/** hunt: the Get started list for the dashboard, or null when it's hidden or there's nothing left that's needed. */
export async function loadGetStarted(settings: SettingsData) {
  if (settings.getStartedHidden) return null;
  const [profile, ai, jobs] = await Promise.all([
    prisma.profile.findFirst({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }], select: { levelFrom: true, levelTo: true, workplaceSeenAt: true } }),
    isAiConfigured(),
    loadJobSearchConfig(),
  ]);
  const list = getStarted({
    profile: Boolean(profile && (profile.levelFrom || profile.levelTo) && profile.workplaceSeenAt),
    ai,
    letter: settings.letterTemplate !== null,
    jobs: enabledPortals(jobs).length > 0,
    agent: settings.agentEnabled,
    // Only a download counts.
    backup: settings.exportedAt !== null,
  }, { admin: (await getSession())?.admin });
  return list.finished ? null : list;
}
