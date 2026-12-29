import "server-only";

import { headers } from "next/headers";

import { ActionError } from "@/lib/action";
import { prisma } from "@/lib/prisma";

import { clientIp, trustsProxy } from "./client-ip";
import { knownBrowser } from "./known-browser";
import { startLoginAttempt } from "./login-throttle";
import { MIN_PASSWORD_LENGTH } from "./password-hash";
import type { SessionAccount } from "./session";
import { tooManyAttemptsMessage } from "./throttle";

// What the actions that take a password or a code share.

/** Refuses a new password before anything is tried, so a typo doesn't use up a try. */
export function refuseBadPassword(password: string, confirm: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) throw new ActionError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  if (password !== confirm) throw new ActionError("The two passwords aren't the same.");
}

/**
 * Counts an attempt, before anything is checked, so a burst can't get past the
 * limit (#329). `name` is what's being tried, usually an account's email; call
 * `succeeded` once it turned out right.
 */
export async function countedAttempt(name: string, account: SessionAccount | null = null): Promise<{ succeeded: () => Promise<void> }> {
  const attempt = await startLoginAttempt(prisma, { ip: clientIp(await headers()), account: name, browser: await knownBrowser(account), ipTrusted: trustsProxy() });
  if (!attempt.allowed) throw new ActionError(tooManyAttemptsMessage(attempt.waitMs));
  return attempt;
}
