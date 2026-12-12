import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

// hunt: time-based one-time codes (RFC 6238), as authenticator apps make them
// (Google Authenticator, Microsoft Authenticator, Aegis, 1Password, …):
// HMAC-SHA1 over 30-second steps, 6 digits, the key in base32.

const STEP_SECONDS = 30;
const DIGITS = 6;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** A new key: 20 random bytes, in base32 as authenticator apps take it. */
export function newTotpKey(): string {
  return toBase32(randomBytes(20));
}

export function toBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function fromBase32(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Not base32.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** The 30-second step `time` falls in. */
export const stepAt = (time: number) => Math.floor(time / 1000 / STEP_SECONDS);

/** The code for one step. */
export function totpCode(key: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", fromBase32(key)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const number = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
  return String(number).padStart(DIGITS, "0");
}

/**
 * The step `code` is for, when it's right now or one step either side (a
 * phone's clock is often a little off), and later than `after`, so a code
 * can't be used twice. Null otherwise.
 */
export function matchTotp(key: string, code: string, { now = Date.now(), after = -1 }: { now?: number; after?: number } = {}): number | null {
  const typed = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(typed)) return null;
  const current = stepAt(now);
  for (const step of [current - 1, current, current + 1]) {
    if (step <= after) continue;
    const expected = totpCode(key, step);
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(typed))) return step;
  }
  return null;
}

/** The address an authenticator app reads from the QR code. */
export function otpauthUrl(key: string, account: string, issuer = "hunt"): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret: key, issuer, algorithm: "SHA1", digits: String(DIGITS), period: String(STEP_SECONDS) });
  return `otpauth://totp/${label}?${params}`;
}

const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** Ten one-time recovery codes, like "k7m2-q9xa-b3np", for when the phone is lost. */
export function newRecoveryCodes(count = 10): string[] {
  const part = () => Array.from({ length: 4 }, () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]).join("");
  // Three groups: too many to try them all against a copy of the hashes.
  return Array.from({ length: count }, () => `${part()}-${part()}-${part()}`);
}

/**
 * How a recovery code is kept: never the code itself. Spaces, dashes and case
 * don't matter. `salt` is the two-step file's own, so the same code hashes
 * differently on every install; without one, as codes made before 1.17 were kept.
 */
export function hashRecoveryCode(code: string, salt = ""): string {
  return createHash("sha256").update(salt).update(code.toLowerCase().replace(/[\s-]/g, "")).digest("hex");
}
