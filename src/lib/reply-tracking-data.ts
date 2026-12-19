import "server-only";

import { isAiConfigured } from "@/lib/ai/config";
import { googleConnection } from "@/lib/google/account";
import { loadMailAccount } from "@/lib/mail/account";
import { replyTracking, type ReplyTracking } from "@/lib/reply-tracking";
import { loadSettings } from "@/lib/settings-data";

type GoogleFacts = { status: string; email?: string; canRead?: boolean; signInProblem?: string | null; syncProblem?: string | null };
type MailboxFacts = { kind: string; email: string; syncProblem: string | null } | null;

/** The facts replyTracking reads, from what a page already loaded. */
export function trackingFrom({ readOn, aiReady, google, mailbox }: { readOn: boolean; aiReady: boolean; google: GoogleFacts; mailbox: MailboxFacts }): ReplyTracking {
  return replyTracking({
    readOn,
    aiReady,
    google:
      google.status === "connected"
        ? { connected: true, canRead: google.canRead === true, email: google.email ?? "", problem: google.signInProblem ?? google.syncProblem ?? null }
        : { connected: false, canRead: false, email: "", problem: null },
    mailbox: mailbox ? { kind: mailbox.kind === "MICROSOFT" || mailbox.kind === "microsoft" ? "microsoft" : "imap", email: mailbox.email, problem: mailbox.syncProblem } : null,
  });
}

/** Whether hunt follows replies now (reply-tracking.ts), from the settings, the mailboxes and the AI. */
export async function loadReplyTracking(): Promise<ReplyTracking> {
  const [settings, google, mailbox, aiReady] = await Promise.all([loadSettings(), googleConnection(), loadMailAccount(), isAiConfigured()]);
  return trackingFrom({ readOn: settings.gmailRead, aiReady, google, mailbox });
}
