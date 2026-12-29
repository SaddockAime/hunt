import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";

import { afterFailure, PER_ACCOUNT, PER_IP, type ThrottlePolicy, type ThrottleState, waitMs } from "./throttle";

// Rate limiting for sign-in (PRD AUTH-5), stored in the database so limits
// survive restarts without Redis. An attempt counts for the client's IP and
// for the account, or, from a browser that signed in to it before
// (known-browser.ts), for the IP and that browser: someone else's guesses
// mustn't keep the person's own browser out (#334). It counts before the
// password is checked: counted after the check, a burst of attempts would all
// get past the limit before the first of them was counted (#329).

const PRUNE_AFTER_MS = 24 * 60 * 60 * 1000;

export const ipKey = (ip: string) => `ip:${ip}`;
export const accountKey = (email: string) => `account:${email}`;
/** The row of a browser that signed in before. */
export const browserKey = (id: string) => `browser:${id}`;

type Tx = Prisma.TransactionClient;

/** Who's trying what: the client's IP, the account's email, and the browser's id when it signed in to it before. */
export type LoginClient = {
  ip: string;
  account: string;
  browser: string | null;
  /**
   * hunt: false when the IP is only what the client says it is (no reverse
   * proxy in front, client-ip.ts). A browser that signed in before is then
   * limited by its own id alone, so nobody can lock its owner out by
   * failing sign-ins under the owner's address.
   */
  ipTrusted?: boolean;
};

export type Attempt =
  | {
      allowed: true;
      /** Call once the password was right: these counters start over. */
      succeeded: () => Promise<void>;
    }
  | { allowed: false; waitMs: number };

/**
 * Counts an attempt, unless one of its limits is blocked, in one transaction,
 * so attempts made at the same time take turns. A wrong password needs nothing
 * more: its attempt is already counted.
 */
export async function startLoginAttempt(db: PrismaClient, client: LoginClient, now = new Date()): Promise<Attempt> {
  const limits = limitsOf(client);
  const wait = await db.$transaction(async (tx) => {
    // Always the IP first, then the other row, so concurrent attempts can't deadlock.
    const rows: { key: string; policy: ThrottlePolicy; state: ThrottleState | null }[] = [];
    for (const [key, policy] of limits) rows.push({ key, policy, state: await lockedRow(tx, key, now) });

    const blocked = Math.max(...rows.map((row) => waitMs(row.state, now)));
    if (blocked > 0) return blocked;
    for (const { key, policy, state } of rows) await tx.loginThrottle.update({ where: { key }, data: { ...afterFailure(state, now, policy), updatedAt: now } });
    await tx.loginThrottle.deleteMany({ where: { updatedAt: { lt: new Date(now.getTime() - PRUNE_AFTER_MS) } } });
    return 0;
  });

  if (wait > 0) return { allowed: false, waitMs: wait };
  return {
    allowed: true,
    succeeded: async () => void (await db.loginThrottle.deleteMany({ where: { key: { in: limits.map(([key]) => key) } } })),
  };
}

function limitsOf({ ip, account, browser, ipTrusted = true }: LoginClient): [string, ThrottlePolicy][] {
  if (browser && !ipTrusted) return [[browserKey(browser), PER_IP]];
  return [[ipKey(ip), PER_IP], browser ? [browserKey(browser), PER_IP] : [accountKey(account), PER_ACCOUNT]];
}

/**
 * The row for `key`, created when there's none, and locked with a write that
 * changes nothing, so concurrent attempts take turns. Null while it holds no
 * failures.
 */
async function lockedRow(tx: Tx, key: string, now: Date): Promise<ThrottleState | null> {
  await tx.$executeRaw`
    INSERT INTO "LoginThrottle" (key, "windowStart", "updatedAt")
    VALUES (${key}, ${now}, ${now})
    ON CONFLICT (key) DO UPDATE SET key = excluded.key`;
  const row = await tx.loginThrottle.findUniqueOrThrow({
    where: { key },
    select: { failures: true, windowStart: true, blockedUntil: true },
  });
  return row.failures === 0 ? null : row;
}
