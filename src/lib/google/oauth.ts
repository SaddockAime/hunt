import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";

import { env, type Env } from "@/lib/env";
import { deriveKey } from "@/lib/keys";
import { decryptSecret, GOOGLE_CLIENT_SECRET, SecretUnreadable } from "@/lib/secrets";
import type { SettingsData } from "@/lib/settings";
import { loadSettings } from "@/lib/settings-data";
import { networkDetail, networkProblem, networkWords, retryAfterMs } from "@/lib/outbound";

import { googleUrl } from "./endpoints";
import { GoogleError } from "./errors";

// Signing in with Google for Gmail and Calendar (E15-1): the OAuth 2.0
// authorization code flow for a web server app, with offline access so a
// refresh token keeps working after the browser is gone. The state is a
// short-lived token signed with a key from DOSSIER_SECRET, so a callback
// can't be forged from another site.

export const CALLBACK_PATH = "/api/google/callback";

/** What Dossier asks Google for, by feature. */
export const SCOPES = {
  identity: ["openid", "email"],
  send: ["https://www.googleapis.com/auth/gmail.send"],
  read: ["https://www.googleapis.com/auth/gmail.readonly"],
  calendar: ["https://www.googleapis.com/auth/calendar.freebusy", "https://www.googleapis.com/auth/calendar.events"],
} as const;

export type ScopeGroup = keyof typeof SCOPES;

/** Whether `granted` (space-separated, as Google returns it) covers a feature. */
export function hasScopes(granted: string, group: ScopeGroup): boolean {
  const scopes = new Set(granted.split(/\s+/));
  return SCOPES[group].every((scope) => scopes.has(scope));
}

/** Where a part of the client comes from: saved in Settings, the environment, nowhere, or saved but unreadable. */
type ClientPartState = "set" | "env" | "none" | "unreadable";

export type GoogleClientConfig = {
  /** The client in effect, or null while Google isn't set up. */
  client: { id: string; secret: string } | null;
  id: string;
  idState: ClientPartState;
  secretState: ClientPartState;
};

type SavedClient = Pick<SettingsData, "googleClientId" | "googleClientSecretEnc">;
type ClientEnv = Pick<Env, "DOSSIER_GOOGLE_CLIENT_ID" | "DOSSIER_GOOGLE_CLIENT_SECRET">;

/**
 * The OAuth client: what's saved in Settings → Google, else the
 * DOSSIER_GOOGLE_CLIENT_* variables, each part on its own.
 */
export function resolveGoogleClient(saved: SavedClient, source: ClientEnv, secret?: string): GoogleClientConfig {
  const fromEnvId = source.DOSSIER_GOOGLE_CLIENT_ID || undefined;
  const id = saved.googleClientId ?? fromEnvId ?? "";
  const idState: ClientPartState = saved.googleClientId ? "set" : fromEnvId ? "env" : "none";
  let clientSecret: string | null = null;
  let secretState: ClientPartState = "none";
  if (saved.googleClientSecretEnc) {
    try {
      clientSecret = decryptSecret(GOOGLE_CLIENT_SECRET, saved.googleClientSecretEnc, secret);
      secretState = "set";
    } catch (error) {
      if (!(error instanceof SecretUnreadable)) throw error;
      secretState = "unreadable";
    }
  } else if (source.DOSSIER_GOOGLE_CLIENT_SECRET) {
    clientSecret = source.DOSSIER_GOOGLE_CLIENT_SECRET;
    secretState = "env";
  }
  return { client: id && clientSecret ? { id, secret: clientSecret } : null, id, idState, secretState };
}

/** The client configuration in effect right now. */
export async function loadGoogleClientConfig(): Promise<GoogleClientConfig> {
  return resolveGoogleClient(await loadSettings(), env);
}

/** The client in effect, or null while Google isn't set up. */
export async function googleClient(): Promise<{ id: string; secret: string } | null> {
  return (await loadGoogleClientConfig()).client;
}

/** Where Google sends the browser back to: DOSSIER_PUBLIC_URL, else the address in use. */
export function redirectUri(origin: string): string {
  return `${env.DOSSIER_PUBLIC_URL ?? origin}${CALLBACK_PATH}`;
}

const STATE_AUDIENCE = "dossier-google-oauth";

/** A state that only this server can make, for ten minutes, carrying where to go back to. */
export async function signState(returnTo: string, secret?: string): Promise<string> {
  return new SignJWT({ returnTo })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(STATE_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(deriveKey("oauth-state", secret));
}

/** The page to go back to from a valid state; null for a forged or expired one. */
export async function verifyState(state: string | null, { secret, now }: { secret?: string; now?: Date } = {}): Promise<string | null> {
  if (!state) return null;
  try {
    const { payload } = await jwtVerify(state, deriveKey("oauth-state", secret), {
      audience: STATE_AUDIENCE,
      algorithms: ["HS256"],
      currentDate: now,
    });
    return typeof payload.returnTo === "string" && payload.returnTo.startsWith("/") && !payload.returnTo.startsWith("//")
      ? payload.returnTo
      : "/settings?section=google";
  } catch {
    return null;
  }
}

/** The cookie that keeps the PKCE verifier until Google sends the browser back (#358), only for the callback. */
export const PKCE_COOKIE = "dossier_google_pkce";

/**
 * A PKCE pair (RFC 7636, #358): the verifier stays with the browser in an
 * httpOnly cookie, the challenge goes to Google, so a code that leaks on the
 * way back is no use without that browser.
 */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

/**
 * Google's consent page for `scopes`. `include_granted_scopes` keeps what was
 * granted before, so features can be added one at a time; `prompt=consent`
 * makes sure a refresh token comes back.
 */
export function authorizeUrl({ clientId, redirect, state, scopes, challenge }: { clientId: string; redirect: string; state: string; scopes: readonly string[]; challenge: string }): string {
  const url = new URL(googleUrl("accounts", "/o/oauth2/v2/auth"));
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: "code",
    scope: [...new Set(scopes)].join(" "),
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

const tokenSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string().optional(),
  scope: z.string().default(""),
  id_token: z.string().optional(),
});
export type TokenAnswer = z.infer<typeof tokenSchema>;

/** The redirect address Google has to be told about, for the message that says so. */
const REDIRECT_MISMATCH = "Google says this server's redirect address isn't one registered for the OAuth client. Add the address shown in Settings → Google to its authorized redirect URIs, then connect again.";

async function postToken(body: Record<string, string>, signal?: AbortSignal): Promise<TokenAnswer> {
  const timeout = AbortSignal.timeout(15_000);
  let response: Response;
  try {
    response = await fetch(googleUrl("oauth2", "/token"), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
      signal: signal ?? timeout,
      cache: "no-store",
    });
  } catch (error) {
    const problem = networkProblem(error, { timedOut: timeout.aborted });
    throw new GoogleError("unavailable", networkWords(problem, "Google"), `token: ${networkDetail(problem)}`, undefined, undefined, { transient: true });
  }
  const json = (await response.json().catch(() => null)) as { error?: string; error_description?: string } | null;
  if (!response.ok) {
    const detail = `token: HTTP ${response.status}${json?.error ? ` ${json.error}` : ""}`;
    // Google having a bad moment, or asking for a pause, says nothing about the client ID and secret.
    if (response.status === 429 || response.status >= 500) {
      throw new GoogleError("unavailable", "Google's sign-in service had a problem. Try again in a moment.", detail, response.status, retryAfterMs(response), { transient: true });
    }
    // invalid_grant: the refresh token was revoked, expired or the password changed.
    if (json?.error === "invalid_grant") throw new GoogleError("revoked", "Google no longer accepts hunt's access. Connect your Google account again.", detail, response.status);
    if (json?.error === "redirect_uri_mismatch" || /redirect_uri/i.test(json?.error_description ?? "")) throw new GoogleError("redirect", REDIRECT_MISMATCH, detail, response.status);
    if (json?.error === "invalid_client" || json?.error === "unauthorized_client") {
      throw new GoogleError("rejected", "Google refused the sign-in. Check the client ID and secret in Settings → Google.", detail, response.status);
    }
    throw new GoogleError("rejected", "Google refused the sign-in. Check the client ID and secret in Settings → Google, and the redirect address.", detail, response.status);
  }
  const parsed = tokenSchema.safeParse(json);
  if (!parsed.success) throw new GoogleError("unavailable", "Google sent an answer hunt doesn't understand.", "token: unexpected shape");
  return parsed.data;
}

/** Trades the code from the callback for tokens, with the PKCE verifier its sign-in started with. */
export async function exchangeCode(code: string, redirect: string, verifier: string): Promise<TokenAnswer> {
  const client = await googleClient();
  if (!client) throw new GoogleError("not-configured", NOT_CONFIGURED);
  return postToken({ code, client_id: client.id, client_secret: client.secret, redirect_uri: redirect, grant_type: "authorization_code", code_verifier: verifier });
}

/** A fresh access token from the refresh token. */
export async function refreshAccessToken(refreshToken: string, signal?: AbortSignal): Promise<TokenAnswer> {
  const client = await googleClient();
  if (!client) throw new GoogleError("not-configured", NOT_CONFIGURED);
  return postToken({ refresh_token: refreshToken, client_id: client.id, client_secret: client.secret, grant_type: "refresh_token" }, signal);
}

/** Tells Google to forget the grant. Best effort, since hunt forgets it either way: false when Google couldn't be asked, so the screen can say where to remove it by hand. */
export async function revokeToken(token: string): Promise<boolean> {
  try {
    const response = await fetch(googleUrl("oauth2", "/revoke"), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      signal: AbortSignal.timeout(10_000),
    });
    // 400 is a token Google no longer has: as good as revoked.
    return response.ok || response.status === 400;
  } catch {
    return false;
  }
}

/**
 * The address in the ID token. It came straight from Google's token
 * endpoint over TLS, so its signature needn't be checked here (OpenID
 * Connect Core §3.1.3.7).
 */
export function emailFromIdToken(idToken: string | undefined): string | null {
  const payload = idToken?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { email?: unknown };
    return typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}

const NOT_CONFIGURED = "Google isn't set up yet. Enter the OAuth client ID and secret in Settings → Google.";
