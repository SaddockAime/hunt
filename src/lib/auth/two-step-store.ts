import "server-only";

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";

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

/** `salt` goes into the recovery codes' hashes; files from before 1.17 have none. */
type Stored = { key: string; recovery: string[]; lastStep: number; since: string; salt?: string };

const fileIn = (dir: string) => path.join(dir, FILE);

/**
 * The saved two-step sign-in: null when it's off (no file). A file that's
 * there but can't be read, or doesn't hold what it should, is "unreadable",
 * never "off": a damaged file must not quietly leave the password alone
 * guarding the door.
 */
function read(dir: string): Stored | "unreadable" | null {
  // No data folder (only in tests that don't set one): nothing was ever saved.
  if (!dir) return null;
  let text: string;
  try {
    text = readFileSync(fileIn(dir), "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? null : "unreadable";
  }
  try {
    const data = JSON.parse(text) as Partial<Stored>;
    if (typeof data.key !== "string" || !Array.isArray(data.recovery)) return "unreadable";
    return { key: data.key, recovery: data.recovery.filter((hash) => typeof hash === "string"), lastStep: Number(data.lastStep) || 0, since: String(data.since ?? ""), ...(typeof data.salt === "string" ? { salt: data.salt } : {}) };
  } catch {
    return "unreadable";
  }
}

/** Written beside the file and moved into place, so a crash half-way never leaves half a file. */
function write(dir: string, stored: Stored): void {
  // A data folder nothing has written to yet (a new copy, a test) may not exist.
  mkdirSync(dir, { recursive: true });
  const temporary = `${fileIn(dir)}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(stored)}\n`, { mode: 0o600 });
  renameSync(temporary, fileIn(dir));
}

/** Whether sign-in asks for a code too. On as well when the file can't be read: see twoStepUnreadable(). */
export function twoStepIsOn(dir = env.DOSSIER_DATA_DIR): boolean {
  return read(dir) !== null;
}

/** Two-step sign-in was set up, but its file can't be read: nobody signs in until `reset-password` clears it. */
export function twoStepUnreadable(dir = env.DOSSIER_DATA_DIR): boolean {
  return read(dir) === "unreadable";
}

/**
 * A mark for session tokens: empty while two-step sign-in is off, and
 * different each time it's turned on, so turning it on signs out every
 * browser that got in with the password alone (session.ts).
 */
export function twoStepMarker(dir = env.DOSSIER_DATA_DIR): string {
  const stored = read(dir);
  return stored === null ? "" : stored === "unreadable" ? ":2s-unreadable" : `:2s-${stored.since}`;
}

/** What Settings shows: since when, and how many recovery codes are left. */
export function twoStepView(dir = env.DOSSIER_DATA_DIR): { on: false } | { on: true; since: string; recoveryLeft: number } {
  const stored = read(dir);
  if (stored === "unreadable") return { on: true, since: "", recoveryLeft: 0 };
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
  if (stored === "unreadable") return false;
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
  const hash = Buffer.from(hashRecoveryCode(code, stored.salt));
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
  const salt = randomBytes(16).toString("hex");
  write(dir, { key: encryptSecret(TWO_STEP_KEY, key), recovery: codes.map((entry) => hashRecoveryCode(entry, salt)), lastStep: step, since: new Date(now).toISOString(), salt });
  return codes;
}

/** New recovery codes in place of the old ones, to show once. Null when two-step sign-in is off. */
export function replaceRecoveryCodes(dir = env.DOSSIER_DATA_DIR): string[] | null {
  const stored = read(dir);
  if (!stored || stored === "unreadable") return null;
  const codes = newRecoveryCodes();
  const salt = randomBytes(16).toString("hex");
  write(dir, { ...stored, recovery: codes.map((entry) => hashRecoveryCode(entry, salt)), salt });
  return codes;
}

export function turnOffTwoStep(dir = env.DOSSIER_DATA_DIR): void {
  rmSync(fileIn(dir), { force: true });
}

