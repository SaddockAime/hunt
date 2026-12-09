import "server-only";

import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { hashPassword, isPasswordHash } from "@/lib/auth/password-hash";
import { env } from "@/lib/env";

// hunt: where the sign-in password's hash comes from. DOSSIER_PASSWORD wins
// while it's set, as in Dossier. Without it, the hash is a file in the data
// folder, written by the first-run page (/first-run), so nobody has to make
// a hash in a terminal and edit .env.
//
// Until a password is chosen, anyone who can reach the server could choose
// it, so the first-run page asks for a one-time token as well. The token is a
// file in the same folder, which only someone with access to the server can
// read; the server prints the link with it at startup, and hunt.sh opens it.

const HASH_FILE = "password-hash";
const TOKEN_FILE = "first-run-token";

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

/** The first-run token, made (readable by the server's user only) when there's none yet. */
export function firstRunToken(dir = env.DOSSIER_DATA_DIR): string {
  const file = fileIn(dir, TOKEN_FILE);
  const existing = readText(file);
  if (existing) return existing;
  const token = randomBytes(24).toString("base64url");
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  return token;
}

/** Whether `candidate` is the first-run token, compared in constant time; false when there's none. */
export function firstRunTokenMatches(candidate: string, dir = env.DOSSIER_DATA_DIR): boolean {
  const token = readText(fileIn(dir, TOKEN_FILE));
  if (!token) return false;
  const [a, b] = [Buffer.from(candidate), Buffer.from(token)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Saves the first password and removes the token. The file is created only
 * if it doesn't exist yet, so two submits at once can't both set one: the
 * second throws, and false is returned.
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
  rmSync(fileIn(dir, TOKEN_FILE), { force: true });
  return true;
}

/** For tests: forget the hash read from the file. */
export function forgetStoredPassword(): void {
  stored = null;
}
