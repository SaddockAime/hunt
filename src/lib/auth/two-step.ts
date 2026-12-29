import "server-only";

import { randomBytes, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, TWO_STEP_KEY } from "@/lib/secrets";

import { hashRecoveryCode, matchTotp, newRecoveryCodes } from "./totp";

// hunt: two-step sign-in, kept on the account: the authenticator key,
// encrypted with DOSSIER_SECRET; the recovery codes, as hashes only; and the
// last step used, so a code works once.

const storedSchema = z.object({ key: z.string(), recovery: z.array(z.string()), lastStep: z.number(), since: z.string(), salt: z.string() });

export type TwoStep = z.infer<typeof storedSchema>;

/**
 * What an account has: null when it's off. A value that isn't what it should
 * be is "unreadable", never "off": damage must not quietly leave the password
 * alone guarding the door.
 */
export function readTwoStep(value: unknown): TwoStep | "unreadable" | null {
  if (value === null || value === undefined) return null;
  const parsed = storedSchema.safeParse(value);
  return parsed.success ? parsed.data : "unreadable";
}

/** What Settings shows: since when, and how many recovery codes are left. */
export function twoStepView(value: unknown): { on: false } | { on: true; since: string; recoveryLeft: number } {
  const stored = readTwoStep(value);
  if (stored === "unreadable") return { on: true, since: "", recoveryLeft: 0 };
  return stored ? { on: true, since: stored.since, recoveryLeft: stored.recovery.length } : { on: false };
}

/** Saves `next`, only over the value that was read, so two sign-ins can't both use one code. */
async function replace(userId: string, before: TwoStep, next: TwoStep): Promise<boolean> {
  const { count } = await prisma.user.updateMany({ where: { id: userId, twoStep: { equals: before } }, data: { twoStep: next } });
  return count > 0;
}

/**
 * Whether `code` is the second step: the authenticator's code for now, not
 * used before, or one of the recovery codes, which is then used up. True when
 * two-step sign-in is off.
 */
export async function secondStepPasses(user: { id: string; twoStep: unknown }, code: string, now = Date.now()): Promise<boolean> {
  const stored = readTwoStep(user.twoStep);
  if (!stored) return true;
  if (stored === "unreadable") return false;
  let key: string;
  try {
    key = decryptSecret(TWO_STEP_KEY, stored.key);
  } catch {
    // DOSSIER_SECRET changed: only a recovery code gets in.
    key = "";
  }
  const step = key ? matchTotp(key, code, { now, after: stored.lastStep }) : null;
  if (step !== null) return replace(user.id, stored, { ...stored, lastStep: step });
  const hash = Buffer.from(hashRecoveryCode(code, stored.salt));
  const index = stored.recovery.findIndex((kept) => kept.length === hash.length && timingSafeEqual(Buffer.from(kept), hash));
  if (index < 0 || !code.trim()) return false;
  return replace(user.id, stored, { ...stored, recovery: stored.recovery.filter((_, at) => at !== index) });
}

const hashedCodes = () => {
  const codes = newRecoveryCodes();
  const salt = randomBytes(16).toString("hex");
  return { codes, salt, recovery: codes.map((entry) => hashRecoveryCode(entry, salt)) };
};

/**
 * Turns two-step sign-in on with `key`, once `code` shows the authenticator has
 * it. Returns the recovery codes to show once, or null when the code is wrong.
 */
export async function turnOnTwoStep(userId: string, key: string, code: string, now = Date.now()): Promise<string[] | null> {
  const step = matchTotp(key, code, { now });
  if (step === null) return null;
  const { codes, salt, recovery } = hashedCodes();
  await prisma.user.update({ where: { id: userId }, data: { twoStep: { key: encryptSecret(TWO_STEP_KEY, key), recovery, lastStep: step, since: new Date(now).toISOString(), salt } } });
  return codes;
}

/** New recovery codes in place of the old ones, to show once. Null when two-step sign-in is off. */
export async function replaceRecoveryCodes(user: { id: string; twoStep: unknown }): Promise<string[] | null> {
  const stored = readTwoStep(user.twoStep);
  if (!stored || stored === "unreadable") return null;
  const { codes, salt, recovery } = hashedCodes();
  return (await replace(user.id, stored, { ...stored, recovery, salt })) ? codes : null;
}

export async function turnOffTwoStep(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { twoStep: Prisma.DbNull } });
}
