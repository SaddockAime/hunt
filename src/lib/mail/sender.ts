import type { GoogleConnection } from "@/lib/google/account";
import { fromLine } from "@/lib/google/mime";

import type { SendingRoute } from "./route";

/**
 * Whether an application's email can go out from hunt: the sender it goes
 * out as, or why not. `via` names the mailbox in Settings → Mailbox when
 * Gmail isn't the one sending.
 */
export type GmailSender = { from: string; via?: "gmail" | "imap" | "microsoft" } | { from: null; reason: "not-configured" | "not-connected" | "no-permission" };

/** hunt: who `name`'s application email goes out as: the mailbox in Settings → Mailbox, else Gmail when it may send. */
export function applicationSender(name: string, route: SendingRoute | null, google: GoogleConnection): GmailSender {
  if (route && route.kind !== "gmail") return { from: fromLine(name, route.address), via: route.kind };
  if (google.status !== "connected") return { from: null, reason: google.status === "not-configured" ? "not-configured" : "not-connected" };
  // Access Google refused can't send until the user connects again.
  if (google.signInProblem) return { from: null, reason: "not-connected" };
  if (!google.canSend) return { from: null, reason: "no-permission" };
  // As the mail goes out: "Jane Doe <jane@gmail.com>" (#358).
  return { from: fromLine(name, google.email) };
}
