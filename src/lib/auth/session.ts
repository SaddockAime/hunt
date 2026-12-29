import "server-only";

import { createHmac } from "node:crypto";

import { EncryptJWT, jwtDecrypt } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { deriveKey } from "@/lib/keys";
import { PRINT_TOKEN_HEADER, printTokenUser } from "@/lib/pdf/print-token";
import { prisma } from "@/lib/prisma";

// Sessions are stateless: the cookie holds an encrypted token (JWE, A256GCM
// with a key derived from DOSSIER_SECRET), so nothing is stored on the server,
// and tampering or a different secret makes it invalid. Each token names the
// account and carries a fingerprint of its password's hash and two-step
// sign-in, so changing the password, or turning two-step sign-in on or off,
// signs out every other browser (AUTH-6). Signing out only deletes the cookie:
// a copied token works until it expires or one of those changes (SECURITY.md).

export const SESSION_COOKIE = "dossier_session";

const HOUR = 60 * 60;
/** How long a sign-in lasts: 24 hours for a browser session (decision in #27), 30 days with "Keep me signed in". */
export const SESSION_LIFETIME = { browser: 24 * HOUR, persistent: 30 * 24 * HOUR } as const;

/** What the cookie says, before the account is looked up. */
export type SessionToken = {
  userId: string;
  /** Signed in with "Keep me signed in". */
  persistent: boolean;
  fingerprint: string;
  issuedAt: Date;
  expiresAt: Date;
};

/** A signed-in session. */
export type Session = Omit<SessionToken, "fingerprint"> & { email: string; admin: boolean };

/** What of an account a session is tied to. */
export type SessionAccount = { id: string; passwordHash: string; twoStep: unknown };

/** A short HMAC of the account's password hash and two-step sign-in, keyed from DOSSIER_SECRET. */
export function accountFingerprint({ passwordHash, twoStep }: Omit<SessionAccount, "id">, key = deriveKey("password-fingerprint")): string {
  const since = (twoStep as { since?: unknown } | null)?.since ?? "";
  return createHmac("sha256", key).update(`${passwordHash} ${since}`, "utf8").digest("base64url").slice(0, 16);
}

const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

type TokenOptions = { key?: Uint8Array; now?: Date };

/** Creates the encrypted session token. */
export async function encodeSession(
  account: SessionAccount,
  { persistent }: { persistent: boolean },
  { key = deriveKey("session"), now = new Date() }: TokenOptions = {},
): Promise<string> {
  const issuedAt = seconds(now);
  return new EncryptJWT({ uid: account.id, persistent, pwd: accountFingerprint(account) })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SESSION_LIFETIME[persistent ? "persistent" : "browser"])
    .encrypt(key);
}

/** Reads a session token; null when it's missing, tampered with, expired or made with another key. */
export async function decodeSession(token: string | undefined, { key = deriveKey("session"), now = new Date() }: TokenOptions = {}): Promise<SessionToken | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtDecrypt(token, key, {
      currentDate: now,
      keyManagementAlgorithms: ["dir"],
      contentEncryptionAlgorithms: ["A256GCM"],
      requiredClaims: ["iat", "exp"],
    });
    if (typeof payload.uid !== "string" || typeof payload.persistent !== "boolean" || typeof payload.pwd !== "string") return null;
    return {
      userId: payload.uid,
      persistent: payload.persistent,
      fingerprint: payload.pwd,
      issuedAt: new Date(payload.iat! * 1000),
      expiresAt: new Date(payload.exp! * 1000),
    };
  } catch {
    return null;
  }
}

/** Whether the browser reached us over HTTPS, as the reverse proxy reports it. */
export async function isHttps(): Promise<boolean> {
  const proto = (await headers()).get("x-forwarded-proto");
  return proto?.split(",")[0]?.trim() === "https";
}

/** Signs the account in: sets the session cookie. Call from a Server Action or route handler. */
export async function startSession(account: SessionAccount, { persistent }: { persistent: boolean }): Promise<void> {
  const token = await encodeSession(account, { persistent });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: await isHttps(),
    // Without maxAge it's a browser-session cookie; the token expires anyway.
    ...(persistent ? { maxAge: SESSION_LIFETIME.persistent } : {}),
  });
}

/** How often an account's "last seen" is written. */
const SEEN_EVERY_MS = 60 * 60 * 1000;

/** The current session, or null when the request isn't signed in. Cached per request. */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = await decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!token) return null;
  const user = await prisma.user.findUnique({ where: { id: token.userId } });
  if (!user || user.disabledAt || accountFingerprint(user) !== token.fingerprint) return null;
  if (!user.seenAt || Date.now() - user.seenAt.getTime() > SEEN_EVERY_MS) await prisma.user.update({ where: { id: user.id }, data: { seenAt: new Date() } });
  const { userId, persistent, issuedAt, expiresAt } = token;
  return { userId, persistent, issuedAt, expiresAt, email: user.email, admin: user.admin };
});

/**
 * Whose data a request reads and writes: the session's user, or the one a
 * print page is rendered for. A session that's no longer good goes to sign in.
 */
export async function requestUserId(): Promise<string> {
  return (await getSession())?.userId ?? (await printTokenUser((await headers()).get(PRINT_TOKEN_HEADER))) ?? redirect("/login");
}

/**
 * The current session, for pages and layouts: sends the visitor to /login
 * when there is none. Proxy (src/proxy.ts) usually redirects first; this is
 * the check that counts, next to the data.
 */
export async function verifySession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Signs the user out: deletes the session cookie (AUTH-7). */
export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
