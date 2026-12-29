import "server-only";

import { randomInt, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { env } from "@/lib/env";

// How the first account proves it's made by whoever runs this copy. hunt writes
// a short code to a file in its data folder (and prints it at start-up), and
// the first-run page asks for it. Anyone can reach the page, but only someone
// who can open that folder or the server's log can read the code.
//
// It works once. Five wrong tries replace it with a new one. While a code is
// still good, asking again keeps it, so a stranger can't swap it under you.

/** The file in the data folder the code is in. */
export const CODE_FILE = "setup-code.txt";

const MAX_WRONG = 5;
// No 0/O, 1/I/L: easy to read off a screen and type.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Wrong tries at the code; in memory, as there's one server. */
let wrong = { code: "", count: 0 };

const fileIn = (dir: string) => path.join(dir, CODE_FILE);
const normalise = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
const shown = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** The code in the file (without its dash), or null when there's none. */
function currentCode(dir: string): string | null {
  try {
    const match = /^\s*([A-Z0-9]{4}-[A-Z0-9]{4})\s*$/m.exec(readFileSync(fileIn(dir), "utf8"));
    return match ? normalise(match[1]) : null;
  } catch {
    return null;
  }
}

function writeNewCode(dir: string): string {
  const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  mkdirSync(dir, { recursive: true });
  writeFileSync(fileIn(dir), ["hunt: your setup code", "", `    ${shown(code)}`, "", `Enter it on hunt's "Make the first account" page. It works once.`, ""].join("\n"), { mode: 0o600 });
  wrong = { code, count: 0 };
  return code;
}

/** The code, as shown (ABCD-EFGH): the one in the file while it's still good, else a new one. */
export function makeCode(dir = env.DOSSIER_DATA_DIR): string {
  return shown(currentCode(dir) ?? writeNewCode(dir));
}

/** Whether `candidate` is the current code (any case, with or without the dash). Too many wrong tries replace it. */
export function codeMatches(candidate: string, dir = env.DOSSIER_DATA_DIR): boolean {
  const code = currentCode(dir);
  if (!code) return false;
  const [a, b] = [Buffer.from(normalise(candidate)), Buffer.from(code)];
  if (a.length === b.length && timingSafeEqual(a, b)) return true;
  if (wrong.code !== code) wrong = { code, count: 0 };
  if (++wrong.count >= MAX_WRONG) writeNewCode(dir);
  return false;
}

/** Deletes the code: it was used. */
export function forgetCode(dir = env.DOSSIER_DATA_DIR): void {
  rmSync(fileIn(dir), { force: true });
  wrong = { code: "", count: 0 };
}
