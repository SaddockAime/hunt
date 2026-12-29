import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

// A password is kept as an argon2id hash, never itself, written as
//
//   argon2id:m=<memory in KiB>,t=<passes>,p=<lanes>:<salt>:<hash>
//
// with the salt and hash in base64url.

/** The shortest password an account takes. */
export const MIN_PASSWORD_LENGTH = 8;

const derive = promisify(argon2);

/** OWASP's recommended argon2id settings: 19 MiB of memory, 2 passes, 1 lane. */
const DEFAULTS = { memory: 19_456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const HASH_BYTES = 32;
/** More memory than this per sign-in would crowd out Chromium in a 1 GB container. */
const MAX_MEMORY = 262_144;

const FORMAT = /^argon2id:m=(\d{1,7}),t=(\d{1,3}),p=(\d{1,3}):([\w-]{22,}):([\w-]{43,})$/;

type PasswordHash = {
  memory: number;
  passes: number;
  parallelism: number;
  salt: Buffer;
  hash: Buffer;
};

/** Reads a hash written by hashPassword(); null when `value` isn't one. */
export function parsePasswordHash(value: string): PasswordHash | null {
  const match = FORMAT.exec(value);
  if (!match) return null;
  const [memory, passes, parallelism] = match.slice(1, 4).map(Number);
  if (passes < 1 || parallelism < 1 || memory < 8 * parallelism || memory > MAX_MEMORY) return null;
  return {
    memory,
    passes,
    parallelism,
    salt: Buffer.from(match[4], "base64url"),
    hash: Buffer.from(match[5], "base64url"),
  };
}

function compute(password: string, { memory, passes, parallelism, salt }: Omit<PasswordHash, "hash">, length: number) {
  return derive("argon2id", { message: password, nonce: salt, memory, passes, parallelism, tagLength: length });
}

/** Hashes `password` with a fresh random salt. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await compute(password, { ...DEFAULTS, salt }, HASH_BYTES);
  const { memory, passes, parallelism } = DEFAULTS;
  return `argon2id:m=${memory},t=${passes},p=${parallelism}:${salt.toString("base64url")}:${hash.toString("base64url")}`;
}

/** Whether `candidate` is the password that `stored` is a hash of. */
export async function verifyPassword(candidate: string, stored: string): Promise<boolean> {
  const parsed = parsePasswordHash(stored);
  if (!parsed) return false;
  const hash = await compute(candidate, parsed, parsed.hash.length);
  return timingSafeEqual(hash, parsed.hash);
}
