import "server-only";

import { randomInt, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { env } from "@/lib/env";

// hunt: how the owner proves it's their copy of hunt, without email or a
// terminal. hunt writes a short one-time code to a file in its data folder,
// and the page asks for it. Anyone can reach the page, but only someone who
// can open that folder (the owner of the computer or server hunt runs on)
// can read the code. Two uses, one file each:
//
//   setup  choosing the first password. Made at start-up (and printed there),
//          kept until the password is chosen.
//   reset  "Forgot your password?". Made on request, lasts 15 minutes.
//
// A code works once. Five wrong tries throw it away; a setup code is
// replaced at once, as the first-run page always needs one. While a code is
// still good, asking again keeps it, so a stranger can't swap it under you.

export type CodePurpose = "setup" | "reset";

/** The file in the data folder each code is in. */
export const CODE_FILE: Record<CodePurpose, string> = { setup: "setup-code.txt", reset: "reset-code.txt" };
/** How long a reset code works. A setup code works until the password is chosen. */
export const RESET_CODE_MINUTES = 15;

const MAX_WRONG = 5;
// No 0/O, 1/I/L: easy to read off a screen and type.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const WORDS: Record<CodePurpose, (code: string) => string[]> = {
  setup: (code) => [
    "hunt: your setup code",
    "",
    `    ${code}`,
    "",
    `Enter it on hunt's "Choose your password" page. It works once.`,
    "",
  ],
  reset: (code) => [
    "hunt: your password reset code",
    "",
    `    ${code}`,
    "",
    `Enter it on hunt's "Forgot your password?" page within ${RESET_CODE_MINUTES} minutes. It works once.`,
    "Didn't ask for it? Ignore this file: nothing changes without the code.",
    "",
  ],
};

/** Wrong tries at each code; in memory, as there's one server. */
const wrong: Record<CodePurpose, { code: string; count: number }> = { setup: { code: "", count: 0 }, reset: { code: "", count: 0 } };

type Where = { dir?: string; now?: number };

const fileIn = (purpose: CodePurpose, dir: string) => path.join(dir, CODE_FILE[purpose]);
const normalise = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
const shown = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** The code in the file (without its dash), or null when there's none or a reset code is too old (then the file goes). */
function currentCode(purpose: CodePurpose, dir: string, now: number): string | null {
  const file = fileIn(purpose, dir);
  try {
    if (purpose === "reset" && now - statSync(file).mtimeMs > RESET_CODE_MINUTES * 60_000) {
      rmSync(file, { force: true });
      return null;
    }
    const match = /^\s*([A-Z0-9]{4}-[A-Z0-9]{4})\s*$/m.exec(readFileSync(file, "utf8"));
    return match ? normalise(match[1]) : null;
  } catch {
    return null;
  }
}

function writeNewCode(purpose: CodePurpose, dir: string): string {
  const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  mkdirSync(dir, { recursive: true });
  writeFileSync(fileIn(purpose, dir), WORDS[purpose](shown(code)).join("\n"), { mode: 0o600 });
  wrong[purpose] = { code, count: 0 };
  return code;
}

/** The code for `purpose`, as shown (ABCD-EFGH): the one in the file while it's still good, else a new one. */
export function makeCode(purpose: CodePurpose, { dir = env.DOSSIER_DATA_DIR, now = Date.now() }: Where = {}): string {
  return shown(currentCode(purpose, dir, now) ?? writeNewCode(purpose, dir));
}

/** Whether `candidate` is the current code (any case, with or without the dash). Too many wrong tries throw the code away. */
export function codeMatches(purpose: CodePurpose, candidate: string, { dir = env.DOSSIER_DATA_DIR, now = Date.now() }: Where = {}): boolean {
  const code = currentCode(purpose, dir, now);
  if (!code) return false;
  const [a, b] = [Buffer.from(normalise(candidate)), Buffer.from(code)];
  if (a.length === b.length && timingSafeEqual(a, b)) return true;
  if (wrong[purpose].code !== code) wrong[purpose] = { code, count: 0 };
  if (++wrong[purpose].count >= MAX_WRONG) {
    if (purpose === "setup") writeNewCode(purpose, dir);
    else forgetCode(purpose, dir);
  }
  return false;
}

/** Deletes the code: it was used. */
export function forgetCode(purpose: CodePurpose, dir = env.DOSSIER_DATA_DIR): void {
  rmSync(fileIn(purpose, dir), { force: true });
  wrong[purpose] = { code: "", count: 0 };
}
