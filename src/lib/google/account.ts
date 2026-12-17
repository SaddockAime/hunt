import "server-only";

import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret, GOOGLE_TOKEN, SecretUnreadable } from "@/lib/secrets";

import { networkDetail, networkProblem, networkWords, pause, readJsonLimited, retryAfterMs } from "@/lib/outbound";

import { GoogleError, isPassing } from "./errors";
import { googleClient, hasScopes, refreshAccessToken, revokeToken, type ScopeGroup } from "./oauth";

// The connected Google account (E15-1) and authorised calls to Google's APIs.
// Access tokens last an hour and are kept in memory only; the refresh token
// is stored encrypted.

const ACCOUNT_ID = "google";

/** What the settings screen may know about the connection: never a token. */
export type GoogleConnection =
  | { status: "not-configured" }
  | { status: "disconnected" }
  | {
      status: "connected";
      email: string;
      canSend: boolean;
      canRead: boolean;
      canUseCalendar: boolean;
      lastSyncAt: Date | null;
      syncProblem: string | null;
      /** Why the saved access can't be used, so nothing is tried until the user connects again (#136); null when it can. */
      signInProblem: string | null;
    };

/** Stored in place of the refresh token once Google refuses it, so nothing asks Google again until a new sign-in. */
const REFUSED = "";
const SIGN_IN_AGAIN = "Google no longer accepts hunt's access. Connect your Google account again.";
const UNREADABLE = "The saved Google access can't be read, probably since DOSSIER_SECRET changed. Connect your Google account again.";

/**
 * Why the saved refresh token can't be used: Google refused it, or it can't
 * be decrypted. An unreadable one is kept, since putting the old
 * DOSSIER_SECRET back makes it work again.
 */
function signInProblem(refreshTokenEnc: string): string | null {
  if (refreshTokenEnc === REFUSED) return SIGN_IN_AGAIN;
  try {
    decryptSecret(GOOGLE_TOKEN, refreshTokenEnc);
    return null;
  } catch {
    return UNREADABLE;
  }
}

export async function loadGoogleAccount() {
  return prisma.googleAccount.findUnique({ where: { id: ACCOUNT_ID } });
}

export async function googleConnection(): Promise<GoogleConnection> {
  if (!(await googleClient())) return { status: "not-configured" };
  const account = await loadGoogleAccount();
  if (!account) return { status: "disconnected" };
  return {
    status: "connected",
    email: account.email,
    canSend: hasScopes(account.scopes, "send"),
    canRead: hasScopes(account.scopes, "read"),
    canUseCalendar: hasScopes(account.scopes, "calendar"),
    lastSyncAt: account.lastSyncAt,
    syncProblem: account.syncProblem,
    signInProblem: signInProblem(account.refreshTokenEnc),
  };
}

/**
 * Saves the account after a sign-in. Google only sends a refresh token on
 * first consent; adding scopes later keeps the stored one.
 */
export async function saveGoogleAccount({ email, refreshToken, scopes }: { email: string; refreshToken: string | undefined; scopes: string }) {
  const existing = await loadGoogleAccount();
  const refreshTokenEnc = refreshToken ? encryptSecret(GOOGLE_TOKEN, refreshToken) : existing?.refreshTokenEnc;
  if (!refreshTokenEnc) throw new GoogleError("rejected", "Google didn't give hunt lasting access. Remove hunt at myaccount.google.com/permissions and connect again.");
  // Another account replaces the old one, and its sync starts afresh.
  const sameAccount = existing?.email.toLowerCase() === email.toLowerCase();
  const merged = sameAccount ? [...new Set([...existing!.scopes.split(/\s+/), ...scopes.split(/\s+/)])].filter(Boolean).join(" ") : scopes;
  await prisma.googleAccount.upsert({
    where: { id: ACCOUNT_ID },
    create: { id: ACCOUNT_ID, email, refreshTokenEnc, scopes },
    update: {
      email,
      refreshTokenEnc,
      scopes: merged,
      // A new token after Google refused the old one: its "connect again" is done.
      ...(refreshToken ? { syncProblem: null } : {}),
      ...(sameAccount ? {} : { historyId: null, lastSyncAt: null, syncProblem: null }),
    },
  });
  tokens.delete(ACCOUNT_ID);
}

/**
 * Disconnects: revokes the grant at Google and forgets the account. Mail
 * already fetched stays. False when Google couldn't be told (offline, or the
 * saved access can't be read): hunt has forgotten it, but the grant is still
 * listed at myaccount.google.com/permissions until it's removed there.
 */
export async function disconnectGoogle(): Promise<boolean> {
  const account = await loadGoogleAccount();
  if (!account) return true;
  let revoked = false;
  try {
    revoked = await revokeToken(decryptSecret(GOOGLE_TOKEN, account.refreshTokenEnc));
  } catch (error) {
    if (!(error instanceof SecretUnreadable)) throw error;
  }
  await prisma.googleAccount.deleteMany({ where: { id: ACCOUNT_ID } });
  tokens.delete(ACCOUNT_ID);
  return revoked;
}

// On globalThis, so the dev server's hot reloads keep them.
const globalForTokens = globalThis as unknown as { googleTokens?: Map<string, { token: string; expires: number }> };
const tokens = (globalForTokens.googleTokens ??= new Map());

/** A valid access token for the connected account, refreshed when it's about to expire. hunt: exported for Test connection (test-connection.ts). */
export async function accessToken(group: ScopeGroup, signal?: AbortSignal): Promise<string> {
  const account = await loadGoogleAccount();
  if (!account) throw new GoogleError("not-connected", "Connect your Google account in Settings → Google first.");
  if (!hasScopes(account.scopes, group)) {
    throw new GoogleError("scope", "hunt doesn't have that permission yet. Allow it in Settings → Google.");
  }
  if (account.refreshTokenEnc === REFUSED) throw new GoogleError("revoked", SIGN_IN_AGAIN);
  const cached = tokens.get(ACCOUNT_ID);
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  let refreshToken: string;
  try {
    refreshToken = decryptSecret(GOOGLE_TOKEN, account.refreshTokenEnc);
  } catch {
    throw new GoogleError("revoked", UNREADABLE);
  }
  try {
    const answer = await refreshAccessToken(refreshToken, signal);
    tokens.set(ACCOUNT_ID, { token: answer.access_token, expires: Date.now() + answer.expires_in * 1000 });
    return answer.access_token;
  } catch (error) {
    throw error instanceof GoogleError && error.problem === "revoked" ? await refused(error) : error;
  }
}

/**
 * Google won't take the saved access again (revoked, expired, or a changed
 * password): it's dropped and the reason kept, so the scheduled checks stop
 * until the user connects again (#136).
 */
async function refused(error: GoogleError): Promise<GoogleError> {
  tokens.delete(ACCOUNT_ID);
  await prisma.googleAccount.updateMany({ where: { id: ACCOUNT_ID }, data: { refreshTokenEnc: REFUSED, syncProblem: error.message } });
  return error;
}

const MAX_BYTES = 30 * 1024 * 1024;
const SLOW_DOWN = "Google asks hunt to slow down. Try again in a few minutes.";
/** Before the second, third and fourth try, when the error passes (public issue 68). */
const RETRY_DELAYS_MS = [1000, 3000, 9000];

/** Google's reason for refusing ("rateLimitExceeded", "accessNotConfigured"), from the body of its error, or "" when it gives none. */
async function refusalReason(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { errors?: { reason?: string }[]; status?: string; details?: { reason?: string }[] } };
    return body.error?.errors?.[0]?.reason ?? body.error?.details?.find((detail) => detail.reason)?.reason ?? body.error?.status ?? "";
  } catch {
    return "";
  }
}

/** Which Google API a URL is for, as the Cloud console names it. */
const apiName = (url: URL) => (url.hostname.startsWith("gmail.") ? "Gmail API" : url.pathname.startsWith("/calendar") ? "Google Calendar API" : "Google API");

/**
 * Calls a Google API with the account's token and returns its JSON. Errors
 * become GoogleErrors; tokens never reach a message or the log. With `retry`,
 * for the inbox check, which nobody waits for: when Google asks for a pause,
 * has a problem of its own or the connection drops, it's asked again a few
 * times, after a while. Gmail refuses a share of a long run of requests that
 * way (public issue 68). A 401 is always tried once more with a fresh token
 * before the access is called revoked: an access token can be refused while
 * the grant behind it is fine.
 */
export async function googleFetch<T = unknown>(
  group: ScopeGroup,
  url: string | URL,
  options: { method?: string; body?: unknown; signal?: AbortSignal; retry?: boolean } = {},
): Promise<T> {
  let refreshed = false;
  for (let attempt = 0; ; attempt++) {
    try {
      return await googleFetchOnce<T>(group, url, options);
    } catch (error) {
      if (error instanceof GoogleError && error.status === 401 && !refreshed) {
        // The cached token may be one Google has since dropped: ask for a new one and go again.
        refreshed = true;
        tokens.delete(ACCOUNT_ID);
        attempt--;
        continue;
      }
      // A call that may already have gone through (a send) is never repeated here.
      if (!options.retry || !isPassing(error) || (error as GoogleError).flags?.maybeSent || attempt >= RETRY_DELAYS_MS.length || options.signal?.aborted) throw error;
      await pause((error as GoogleError).retryAfterMs ?? RETRY_DELAYS_MS[attempt], options.signal);
    }
  }
}

async function googleFetchOnce<T>(
  group: ScopeGroup,
  url: string | URL,
  { method = "GET", body, signal }: { method?: string; body?: unknown; signal?: AbortSignal },
): Promise<T> {
  const token = await accessToken(group, signal);
  const timeout = AbortSignal.timeout(30_000);
  const target = new URL(url);
  const path = target.pathname;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-store",
    });
  } catch (error) {
    const problem = networkProblem(error, { timedOut: timeout.aborted });
    // A send that timed out or dropped may have gone out: saying "couldn't reach Google" would invite a second one.
    const maybeSent = method !== "GET" && problem.maybeReceived;
    const message = maybeSent
      ? group === "send"
        ? "Google didn't confirm in time, so hunt can't tell whether the email went out. Check your Sent folder in Gmail before sending it again."
        : "Google didn't confirm in time, so hunt can't tell whether that went through. Check in Google before trying again."
      : networkWords(problem, "Google");
    throw new GoogleError("unavailable", message, `${path}: ${networkDetail(problem)}`, undefined, undefined, { transient: true, maybeSent });
  }
  if (response.status === 401) {
    tokens.delete(ACCOUNT_ID);
    throw new GoogleError("revoked", "Google no longer accepts hunt's access. Connect your Google account again.", `${path}: 401`, 401);
  }
  if (response.status === 403) {
    // Gmail says 403 for its per-user rate limit too, not only for a missing permission: the reason tells them apart.
    const reason = await refusalReason(response);
    if (/rateLimit|quota|dailyLimit/i.test(reason)) throw new GoogleError("quota", SLOW_DOWN, `${path}: 403 ${reason}`, 403, retryAfterMs(response));
    // The API itself is off in the user's own Cloud project: a setup step, not a permission to grant.
    if (/accessNotConfigured|SERVICE_DISABLED/i.test(reason)) {
      throw new GoogleError(
        "rejected",
        `The ${apiName(target)} isn't turned on in your Google Cloud project. Open APIs & Services → Library in the Cloud console, enable it, wait a minute and try again.`,
        `${path}: 403 ${reason}`,
        403,
      );
    }
    throw new GoogleError("scope", "Google refused that. Check the permissions in Settings → Google.", `${path}: 403${reason ? ` ${reason}` : ""}`, 403);
  }
  if (response.status === 429) throw new GoogleError("quota", SLOW_DOWN, `${path}: 429`, 429, retryAfterMs(response));
  if (response.status === 404 || response.status === 410) {
    throw new GoogleError("unavailable", "Google couldn't find that. It may have been deleted.", `${path}: ${response.status}`, response.status);
  }
  if (!response.ok) throw new GoogleError("unavailable", "Google had a problem with that. Try again in a moment.", `${path}: HTTP ${response.status}`, response.status, retryAfterMs(response));
  if (response.status === 204) return undefined as T;
  // Read as it arrives, so the limit doesn't depend on a Content-Length Google may not send.
  const read = await readJsonLimited<T>(response, MAX_BYTES);
  if (!read.ok) {
    throw new GoogleError("unavailable", read.reason === "too-big" ? "Google's answer was too big." : "Google sent an answer hunt doesn't understand.", `${path}: ${read.reason}`);
  }
  return read.data;
}
