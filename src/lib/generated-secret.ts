import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// hunt: DOSSIER_SECRET without anyone making one. When it isn't set, the
// server makes a random one once and keeps it in the data folder, readable by
// the server's user only, as it does the password (auth/password-store.ts).
// It encrypts the keys saved in Settings and signs the sign-in cookie, so the
// file has to stay: losing it means entering the keys again and signing in
// again. It goes with the data folder's backups.

export const SECRET_FILE = "secret";

/** What the server says the first time it makes one. */
const madeSecretMessage = (file: string) =>
  `hunt made DOSSIER_SECRET for you and saved it in ${file}. Keep that file: it unlocks the keys saved in Settings. To choose your own, set DOSSIER_SECRET.`;

function read(file: string): string | null {
  try {
    return readFileSync(file, "utf8").trim() || null;
  } catch {
    return null;
  }
}

/**
 * The environment with DOSSIER_SECRET filled in from the data folder, made
 * there first if need be. A set DOSSIER_SECRET is left as it is. When the
 * folder can't be written, the environment comes back unchanged, and the
 * usual "DOSSIER_SECRET is not set" says what to do.
 */
export function withGeneratedSecret(source: Record<string, string | undefined>, log: (message: string) => void = console.info): Record<string, string | undefined> {
  if (source.DOSSIER_SECRET?.trim()) return source;
  const dir = path.resolve(/* turbopackIgnore: true */ source.DOSSIER_DATA_DIR?.trim() || "/data");
  const file = path.join(dir, SECRET_FILE);
  const saved = read(file);
  if (saved) return { ...source, DOSSIER_SECRET: saved };
  const secret = randomBytes(32).toString("base64url");
  try {
    mkdirSync(dir, { recursive: true });
    // Only if there's none yet: with two at once, the second reads the first's.
    writeFileSync(file, `${secret}\n`, { mode: 0o600, flag: "wx" });
  } catch {
    // Another process is making it right now: its file may be there before its contents are.
    for (let attempt = 0; attempt < 20; attempt++) {
      const other = read(file);
      if (other) return { ...source, DOSSIER_SECRET: other };
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
    return source;
  }
  log(madeSecretMessage(file));
  return { ...source, DOSSIER_SECRET: secret };
}
