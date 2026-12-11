import "server-only";

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";
import { decryptSecret, encryptSecret, TWO_STEP_KEY } from "@/lib/secrets";

import { hashRecoveryCode, matchTotp, newRecoveryCodes } from "./totp";

// hunt: two-step sign-in, kept beside the password (password-store.ts) in
// the data folder: the authenticator key, encrypted with DOSSIER_SECRET; the
// recovery codes, as hashes only; and the last step used, so a code works
// once. Not in the database, so exports, imports and Delete everything
// leave it alone, and `./hunt.sh reset-password` turns it off with the
// password. Everything here is synchronous: two sign-ins can't both use one
// code.

const FILE = "two-step.json";

type Stored = { key: string; recovery: string[]; lastStep: number; since: string };

const fileIn = (dir: string) => path.join(dir, FILE);

function read(dir: string): Stored | null {
  try {
    const data = JSON.parse(readFileSync(fileIn(dir), "utf8")) as Partial<Stored>;
    if (typeof data.key !== "string" || !Array.isArray(data.recovery)) return null;
    return { key: data.key, recovery: data.recovery.filter((hash) => typeof hash === "string"), lastStep: Number(data.lastStep) || 0, since: String(data.since ?? "") };
  } catch {
    return null;
  }
}

function write(dir: string, stored: Stored): void {
  writeFileSync(fileIn(dir), `${JSON.stringify(stored)}\n`, { mode: 0o600 });
}

/** Whether sign-in asks for a code too. */
export function twoStepIsOn(dir = env.DOSSIER_DATA_DIR): boolean {
  return read(dir) !== null;
}

/** What Settings shows: since when, and how many recovery codes are left. */
export function twoStepView(dir = env.DOSSIER_DATA_DIR): { on: false } | { on: true; since: string; recoveryLeft: number } {
  const stored = read(dir);
  return stored ? { on: true, since: stored.since, recoveryLeft: stored.recovery.length } : { on: false };
}

/**
 * Whether `code` is the second step: the authenticator's code for now, not
 * used before, or one of the recovery codes, which is then used up. True
 * when two-step sign-in is off.
 */
export function secondStepPasses(code: string, { dir = env.DOSSIER_DATA_DIR, now = Date.now() }: { dir?: string; now?: number } = {}): boolean {
  const stored = read(dir);
  if (!stored) return true;
  let key: string;
  try {
    key = decryptSecret(TWO_STEP_KEY, stored.key);
  } catch {
    // DOSSIER_SECRET changed: only a recovery code gets in.
    key = "";
  }
  const step = key ? matchTotp(key, code, { now, after: stored.lastStep }) : null;
  if (step !== null) {
    write(dir, { ...stored, lastStep: step });
    return true;
  }
  const hash = Buffer.from(hashRecoveryCode(code));
  const index = stored.recovery.findIndex((kept) => kept.length === hash.length && timingSafeEqual(Buffer.from(kept), hash));
  if (index < 0 || !code.trim()) return false;
  write(dir, { ...stored, recovery: stored.recovery.filter((_, at) => at !== index) });
  return true;
}

/**
 * Turns two-step sign-in on with `key`, once `code` shows the authenticator
 * has it. Returns the recovery codes to show once, or null when the code is
 * wrong.
 */
export function turnOnTwoStep(key: string, code: string, { dir = env.DOSSIER_DATA_DIR, now = Date.now() }: { dir?: string; now?: number } = {}): string[] | null {
  const step = matchTotp(key, code, { now });
  if (step === null) return null;
  const codes = newRecoveryCodes();
  write(dir, { key: encryptSecret(TWO_STEP_KEY, key), recovery: codes.map(hashRecoveryCode), lastStep: step, since: new Date(now).toISOString() });
  return codes;
}

/** New recovery codes in place of the old ones, to show once. Null when two-step sign-in is off. */
export function replaceRecoveryCodes(dir = env.DOSSIER_DATA_DIR): string[] | null {
  const stored = read(dir);
  if (!stored) return null;
  const codes = newRecoveryCodes();
  write(dir, { ...stored, recovery: codes.map(hashRecoveryCode) });
  return codes;
}

export function turnOffTwoStep(dir = env.DOSSIER_DATA_DIR): void {
  rmSync(fileIn(dir), { force: true });
}

