import type { Metadata } from "next";

import { isAiConfigured } from "@/lib/ai/config";
import { googleConnection } from "@/lib/google/account";
import { applicationChoices, loadInbox } from "@/lib/google/inbox-data";
import { loadMailAccount } from "@/lib/mail/account";
import { loadSettings } from "@/lib/settings-data";
import { userTimeZone } from "@/lib/time-zone";

import { InboxScreen } from "./inbox-screen";

export const metadata: Metadata = { title: "Inbox" };

/**
 * Employers' replies from Gmail (E15-3): the ones waiting for an answer,
 * mail that couldn't be linked to an application, and recent updates.
 */
export default async function InboxPage() {
  const [inbox, connection, settings, aiReady, timeZone, applications, mailbox] = await Promise.all([
    loadInbox(),
    googleConnection(),
    loadSettings(),
    isAiConfigured(),
    userTimeZone(),
    applicationChoices(),
    loadMailAccount(),
  ]);
  const gmail = connection.status === "connected" && connection.canRead && settings.gmailRead ? connection : null;
  // hunt: the mailbox in Settings → Mailbox counts too, while Read replies is on; the last check of either, and a problem with either.
  const read = settings.gmailRead ? mailbox : null;
  const checks = [gmail?.lastSyncAt, read?.lastSyncAt].filter((date): date is Date => Boolean(date));
  return (
    <InboxScreen
      inbox={inbox}
      connected={gmail !== null || read !== null}
      configured={connection.status !== "not-configured"}
      lastSync={checks.length > 0 ? new Date(Math.max(...checks.map((date) => date.getTime()))) : null}
      problem={read?.syncProblem ?? gmail?.syncProblem ?? null}
      aiReady={aiReady}
      timeZone={timeZone}
      applications={applications}
    />
  );
}
