import "server-only";

import { isAiConfigured } from "@/lib/ai/config";
import { listBackups } from "@/lib/backups";
import { enabledPortals, loadJobSearchConfig } from "@/lib/job-search/config";
import { listChannels } from "@/lib/notifications/store";
import { prisma } from "@/lib/prisma";
import type { SettingsData } from "@/lib/settings";

import { getStarted } from "./get-started";

/** hunt: the Get started list for the dashboard, or null when it's hidden or there's nothing left that's needed. */
export async function loadGetStarted(settings: SettingsData) {
  if (settings.getStartedHidden) return null;
  const [profile, ai, jobs, google, mailbox, channels, backups] = await Promise.all([
    prisma.profile.findFirst({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }], select: { levelFrom: true, levelTo: true, workplaceSeenAt: true } }),
    isAiConfigured(),
    loadJobSearchConfig(),
    prisma.googleAccount.count(),
    prisma.mailAccount.count(),
    listChannels(),
    listBackups().catch(() => []),
  ]);
  const list = getStarted({
    profile: Boolean(profile && (profile.levelFrom || profile.levelTo) && profile.workplaceSeenAt),
    ai,
    letter: settings.letterTemplate !== null,
    jobs: enabledPortals(jobs).length > 0,
    agent: settings.agentEnabled,
    mail: google + mailbox > 0,
    notifications: channels.length > 0,
    backup: backups.length > 0,
  });
  return list.finished ? null : list;
}
