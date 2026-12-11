import "server-only";

import { accessToken, loadGoogleAccount } from "./account";
import { busyTimes } from "./calendar";
import { GoogleError } from "./errors";
import { currentHistoryId } from "./gmail";
import { hasScopes, type ScopeGroup } from "./oauth";

// hunt: Settings → Google → Test connection. For each permission given, one
// harmless request that only reads: a fresh token for sending (nothing is
// sent), Gmail's mailbox position for reading, and an hour of free/busy for
// the calendar. Nothing is kept from the answers.

export type ConnectionCheck = { group: Exclude<ScopeGroup, "identity">; ok: boolean; text: string };

const LABELS: Record<ConnectionCheck["group"], string> = {
  send: "Sending from your address",
  read: "Reading your mail",
  calendar: "Your calendar",
};

const PROBES: Record<ConnectionCheck["group"], () => Promise<unknown>> = {
  send: () => accessToken("send"),
  read: () => currentHistoryId(),
  calendar: () => busyTimes("primary", new Date(), new Date(Date.now() + 3_600_000)),
};

/** Each permission's check, in order; an empty list when no account is connected. */
export async function testGoogleConnection(): Promise<ConnectionCheck[]> {
  const account = await loadGoogleAccount();
  if (!account) return [];
  const checks: ConnectionCheck[] = [];
  for (const group of ["send", "read", "calendar"] as const) {
    if (!hasScopes(account.scopes, group)) {
      checks.push({ group, ok: false, text: `${LABELS[group]}: not allowed. Connect again and tick it on Google's page to use it.` });
      continue;
    }
    try {
      await PROBES[group]();
      checks.push({ group, ok: true, text: `${LABELS[group]}: works.` });
    } catch (error) {
      if (!(error instanceof GoogleError)) throw error;
      checks.push({ group, ok: false, text: `${LABELS[group]}: ${error.message}` });
    }
  }
  return checks;
}
