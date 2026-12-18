import "server-only";

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { hashPassword, isPasswordHash } from "@/lib/auth/password-hash";
import { env } from "@/lib/env";

// hunt: where the sign-in password's hash comes from. DOSSIER_PASSWORD wins
// while it's set, as in Dossier. Without it, the hash is a file in the data
// folder, written by the first-run page (/first-run), so nobody has to make
// a hash in a terminal and edit .env.
//
// Until a password is chosen, anyone who can reach the server could choose
// it, so the first-run page asks for the setup code as well (owner-code.ts).

const HASH_FILE = "password-hash";

/** The shortest password the first-run page accepts. */
export const MIN_PASSWORD_LENGTH = 8;

/** A stored hash, once read: it only changes through savePassword() or a restart. */
let stored: string | null = null;

const fileIn = (dir: string, name: string) => path.join(dir, name);

function readText(file: string): string | null {
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    return null;
  }
}

/** The hash sign-ins are checked against: DOSSIER_PASSWORD, else the one chosen on the first-run page; null until there's one. */
export function passwordHash(dir = env.DOSSIER_DATA_DIR): string | null {
  if (env.DOSSIER_PASSWORD) return env.DOSSIER_PASSWORD;
  if (stored) return stored;
  const text = readText(fileIn(dir, HASH_FILE));
  if (text && isPasswordHash(text)) stored = text;
  return stored;
}

/** Whether a password has been chosen, in .env or on the first-run page. */
export function passwordIsSet(dir = env.DOSSIER_DATA_DIR): boolean {
  return passwordHash(dir) !== null;
}

/**
 * Saves the first password. The file is created only if it doesn't exist
 * yet, so two submits at once can't both set one: the second throws, and
 * false is returned.
 */
export async function savePassword(password: string, dir = env.DOSSIER_DATA_DIR): Promise<boolean> {
  if (passwordIsSet(dir)) return false;
  const hash = await hashPassword(password);
  mkdirSync(dir, { recursive: true });
  try {
    writeFileSync(fileIn(dir, HASH_FILE), `${hash}\n`, { mode: 0o600, flag: "wx" });
  } catch {
    return false;
  }
  stored = hash;
  return true;
}

/**
 * hunt: a new password in place of a forgotten one, after the reset code
 * (owner-code.ts) proved the person can open hunt's data folder. Sessions
 * made with the old password stop working: they carry its fingerprint.
 */
export async function replacePassword(password: string, dir = env.DOSSIER_DATA_DIR): Promise<void> {
  const hash = await hashPassword(password);
  mkdirSync(dir, { recursive: true });
  writeFileSync(fileIn(dir, HASH_FILE), `${hash}\n`, { mode: 0o600 });
  stored = hash;
}

/** For tests: forget the hash read from the file. */
export function forgetStoredPassword(): void {
  stored = null;
}
