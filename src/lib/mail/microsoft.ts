import "server-only";

import { z } from "zod";

import { env } from "@/lib/env";
import { buildMessage, htmlToText, type OutgoingMail } from "@/lib/google/mime";
import { decryptSecret, MICROSOFT_CLIENT_SECRET, SecretUnreadable } from "@/lib/secrets";
import { loadSettings } from "@/lib/settings-data";

import { loadMailAccount, mailSecret, updateMailSecret } from "./account";
import { isPassing } from "@/lib/google/errors";
import { networkDetail, networkProblem, networkWords, readJsonLimited, retryAfterMs, withRetry } from "@/lib/outbound";

import { MailError } from "./errors";
import { imapThread, MICROSOFT_ID, type IncomingMail } from "./incoming";

// hunt: Outlook.com and Microsoft 365 through Microsoft Graph, with the
// user's own app registration (as with Google, hunt has no app of its own).
// Outlook.com no longer takes passwords over IMAP, so this is the way in.
// Mail only: reading the inbox and sending. Threads follow the Message-IDs,
// as IMAP's do (incoming.ts), so a reply finds the application it answers.

export const MICROSOFT_CALLBACK = "/api/microsoft/callback";
export const MICROSOFT_PKCE_COOKIE = "hunt_microsoft_pkce";
/** What hunt asks Microsoft for: who you are, reading mail, sending mail, and staying signed in. */
const MICROSOFT_SCOPES = ["openid", "email", "offline_access", "User.Read", "Mail.Read", "Mail.Send"] as const;

/** Microsoft's sign-in for any account: personal (Outlook.com) or work and school (Microsoft 365). */
const LOGIN = "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH = "https://graph.microsoft.com/v1.0";

/** The most of Microsoft's answer that is read: a page of mail with bodies is far below this. */
const MAX_ANSWER_BYTES = 20 * 1024 * 1024;

/** The first check looks this far back, as Gmail's does. */
const FIRST_LOOK_DAYS = 21;
/** At most this many pages of mail a check. */
const MAX_PAGES = 10;

/** Where Microsoft sends the browser back to: DOSSIER_PUBLIC_URL, else the address in use. */
export const microsoftRedirectUri = (origin: string) => `${env.DOSSIER_PUBLIC_URL ?? origin}${MICROSOFT_CALLBACK}`;

/** The app registration, entered in Settings → Mailbox; null until both parts are there. */
export async function microsoftClient(): Promise<{ id: string; secret: string } | null> {
  const settings = await loadSettings();
  if (!settings.microsoftClientId || !settings.microsoftClientSecretEnc) return null;
  try {
    return { id: settings.microsoftClientId, secret: decryptSecret(MICROSOFT_CLIENT_SECRET, settings.microsoftClientSecretEnc) };
  } catch (error) {
    if (error instanceof SecretUnreadable) return null;
    throw error;
  }
}

export function microsoftAuthorizeUrl({ clientId, redirect, state, challenge }: { clientId: string; redirect: string; state: string; challenge: string }): string {
  const url = new URL(`${LOGIN}/authorize`);
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirect,
    response_mode: "query",
    scope: MICROSOFT_SCOPES.join(" "),
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

const tokenSchema = z.object({ access_token: z.string(), expires_in: z.number(), refresh_token: z.string().optional(), scope: z.string().default(""), id_token: z.string().optional() });
type TokenAnswer = z.infer<typeof tokenSchema>;

/** Microsoft's error code ("AADSTS50011") from a sign-in answer: the code is safe to log, the description isn't. */
const aadCode = (description: string | undefined) => /AADSTS\d+/.exec(description ?? "")?.[0];

async function postToken(body: Record<string, string>): Promise<TokenAnswer> {
  const timeout = AbortSignal.timeout(15_000);
  let response: Response;
  try {
    response = await fetch(`${LOGIN}/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
      signal: timeout,
      cache: "no-store",
    });
  } catch (error) {
    const problem = networkProblem(error, { timedOut: timeout.aborted });
    throw new MailError(networkWords(problem, "Microsoft"), `token: ${networkDetail(problem)}`, { transient: true });
  }
  const read = await readJsonLimited<{ error?: string; error_description?: string }>(response, MAX_ANSWER_BYTES);
  const json = read.ok ? read.data : null;
  if (!response.ok) {
    const code = aadCode(json?.error_description);
    const detail = `token: HTTP ${response.status}${json?.error ? ` ${json.error}` : ""}${code ? ` ${code}` : ""}`;
    // Microsoft having a bad moment, or asking for a pause, says nothing about the application's ID and secret.
    if (response.status === 429 || response.status >= 500) {
      throw new MailError("Microsoft's sign-in service had a problem. Try again in a moment.", detail, { status: response.status, retryAfterMs: retryAfterMs(response), transient: true });
    }
    if (json?.error === "invalid_grant") {
      throw new MailError("Microsoft no longer accepts hunt's access. Connect your Microsoft account again.", detail, { problem: "revoked", status: response.status });
    }
    // AADSTS50011: the redirect address isn't one registered on the app.
    if (code === "AADSTS50011" || code === "AADSTS500112") {
      throw new MailError(
        "Microsoft says this server's redirect address isn't registered on the app. Add the address shown in Settings → Mailbox as a Web redirect URI, then connect again.",
        detail,
        { problem: "redirect", status: response.status },
      );
    }
    // AADSTS7000215: wrong secret (use the secret's Value, not its ID). AADSTS700016: no such application.
    throw new MailError("Microsoft refused the sign-in. Check the application (client) ID and the secret's value in Settings → Mailbox.", detail, { problem: "rejected", status: response.status });
  }
  const parsed = tokenSchema.safeParse(json);
  if (!parsed.success) throw new MailError("Microsoft sent an answer hunt doesn't understand.", "token: unexpected shape");
  return parsed.data;
}

/** Trades the callback's code for tokens, with the PKCE verifier its sign-in started with. */
export async function exchangeMicrosoftCode(code: string, redirect: string, verifier: string): Promise<TokenAnswer> {
  const client = await microsoftClient();
  if (!client) throw new MailError("Enter the Microsoft application (client) ID and secret in Settings → Mailbox first.");
  return postToken({ client_id: client.id, client_secret: client.secret, code, redirect_uri: redirect, grant_type: "authorization_code", code_verifier: verifier, scope: MICROSOFT_SCOPES.join(" ") });
}

const globalForTokens = globalThis as unknown as { microsoftToken?: { token: string; expires: number }; microsoftRefresh?: Promise<string> };

/**
 * A valid access token, refreshed when it's about to expire; Microsoft's new
 * refresh token is kept. One refresh at a time: Microsoft replaces the
 * refresh token with each use, so two at once would spend the same one twice
 * and the second would be refused.
 */
async function accessToken(): Promise<string> {
  const cached = globalForTokens.microsoftToken;
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  globalForTokens.microsoftRefresh ??= refreshToken().finally(() => {
    globalForTokens.microsoftRefresh = undefined;
  });
  return globalForTokens.microsoftRefresh;
}

async function refreshToken(): Promise<string> {
  const [account, client] = await Promise.all([loadMailAccount(), microsoftClient()]);
  if (!account || account.kind !== "MICROSOFT") throw new MailError("Connect your Microsoft account in Settings → Mailbox first.");
  if (!client) throw new MailError("Enter the Microsoft application (client) ID and secret in Settings → Mailbox again.");
  const answer = await postToken({ client_id: client.id, client_secret: client.secret, refresh_token: mailSecret(account), grant_type: "refresh_token", scope: MICROSOFT_SCOPES.join(" ") });
  if (answer.refresh_token) await updateMailSecret(answer.refresh_token);
  globalForTokens.microsoftToken = { token: answer.access_token, expires: Date.now() + answer.expires_in * 1000 };
  return answer.access_token;
}

/** Forgets the access token, after a disconnect or a new sign-in. */
export function forgetMicrosoftToken(): void {
  globalForTokens.microsoftToken = undefined;
}

/** Graph no longer knows the place a check stopped at (HTTP 410): the look starts over. */
class DeltaExpired extends MailError {
  constructor() {
    super("Microsoft asked hunt to start the inbox check over. Press Check now again.");
  }
}

/** Before the second, third and fourth try of a read, when Microsoft is busy or the connection drops. */
const RETRY_DELAYS_MS = [1000, 3000, 9000];

async function graph<T>(url: string, init: { method?: string; body?: string; headers?: Record<string, string>; token?: string } = {}): Promise<T> {
  const method = init.method ?? "GET";
  let refreshed = false;
  // A read is asked again when it passes; a send never is, since it may have gone out.
  return withRetry(
    async () => {
      for (;;) {
        try {
          return await graphOnce<T>(url, { ...init, method });
        } catch (error) {
          // The access token may be one Microsoft has dropped: a fresh one, once, before the access is called revoked.
          if (error instanceof MailError && error.status === 401 && !init.token && !refreshed) {
            refreshed = true;
            forgetMicrosoftToken();
            continue;
          }
          throw error;
        }
      }
    },
    { delays: method === "GET" ? RETRY_DELAYS_MS : [], again: (error) => error instanceof MailError && !error.flags.maybeSent && isPassing(error) },
  );
}

async function graphOnce<T>(url: string, init: { method: string; body?: string; headers?: Record<string, string>; token?: string }): Promise<T> {
  const token = init.token ?? (await accessToken());
  const timeout = AbortSignal.timeout(30_000);
  const target = url.startsWith("https://") ? url : `${GRAPH}${url}`;
  const path = new URL(target).pathname;
  let response: Response;
  try {
    response = await fetch(target, { method: init.method, headers: { authorization: `Bearer ${token}`, ...init.headers }, body: init.body, signal: timeout, cache: "no-store" });
  } catch (error) {
    const problem = networkProblem(error, { timedOut: timeout.aborted });
    // A send that timed out or dropped may have gone out: saying "couldn't reach Microsoft" would invite a second one.
    const maybeSent = init.method !== "GET" && problem.maybeReceived;
    const message = maybeSent
      ? "Microsoft didn't confirm in time, so hunt can't tell whether the email went out. Check Sent Items in Outlook before sending it again."
      : networkWords(problem, "Microsoft");
    throw new MailError(message, `${path}: ${networkDetail(problem)}`, { transient: true, maybeSent });
  }
  if (response.status === 401) {
    forgetMicrosoftToken();
    throw new MailError("Microsoft no longer accepts hunt's access. Connect your Microsoft account again.", `${path}: 401`, { problem: "revoked", status: 401 });
  }
  if (response.status === 410) throw new DeltaExpired();
  if (response.status === 403) throw new MailError("Microsoft refused that. Connect again and allow reading and sending mail.", `${path}: 403`, { problem: "scope", status: 403 });
  if (response.status === 429) throw new MailError("Microsoft asked hunt to slow down. It tries again later.", `${path}: 429`, { problem: "quota", status: 429, retryAfterMs: retryAfterMs(response) });
  if (!response.ok) throw new MailError("Microsoft had a problem with that. Try again in a moment.", `${path}: HTTP ${response.status}`, { status: response.status, retryAfterMs: retryAfterMs(response) });
  if (response.status === 202 || response.status === 204) return undefined as T;
  // Read as it arrives, so the limit doesn't depend on a Content-Length Microsoft may not send.
  const read = await readJsonLimited<T>(response, MAX_ANSWER_BYTES);
  if (!read.ok) throw new MailError(read.reason === "too-big" ? "Microsoft's answer was too big." : "Microsoft sent an answer hunt doesn't understand.", `${path}: ${read.reason}`);
  return read.data;
}

/** The signed-in account's address, right after the sign-in. */
export async function microsoftAddress(accessTokenValue: string): Promise<string | null> {
  const me = await graph<{ mail?: string | null; userPrincipalName?: string | null }>("/me?$select=mail,userPrincipalName", { token: accessTokenValue });
  return me.mail || me.userPrincipalName || null;
}

type GraphMessage = {
  id: string;
  subject?: string | null;
  internetMessageId?: string | null;
  internetMessageHeaders?: { name: string; value: string }[] | null;
  from?: { emailAddress?: { name?: string; address?: string } } | null;
  toRecipients?: { emailAddress?: { name?: string; address?: string } }[] | null;
  receivedDateTime?: string | null;
  isDraft?: boolean | null;
  body?: { contentType?: string; content?: string } | null;
  "@removed"?: unknown;
};

const person = (entry: { emailAddress?: { name?: string; address?: string } } | null | undefined) => {
  const { name, address = "" } = entry?.emailAddress ?? {};
  return name && name !== address ? `${name.replace(/[<>"]/g, "")} <${address}>` : address;
};

/** A Graph message as the inbox check keeps it. */
export function graphToIncoming(message: GraphMessage, ownAddress: string): IncomingMail | null {
  if (message["@removed"] || !message.internetMessageId) return null;
  const header = (name: string) => message.internetMessageHeaders?.find((entry) => entry.name.toLowerCase() === name)?.value ?? null;
  const text = message.body?.content ?? "";
  const from = message.from?.emailAddress?.address ?? "";
  return {
    id: `${MICROSOFT_ID}${message.id}`,
    threadId: imapThread({ messageId: message.internetMessageId, inReplyTo: header("in-reply-to"), references: header("references") }),
    from: person(message.from),
    to: (message.toRecipients ?? []).map(person).join(", "),
    subject: message.subject ?? "",
    messageId: message.internetMessageId,
    text: message.body?.contentType === "html" ? htmlToText(text) : text,
    date: new Date(message.receivedDateTime ?? Date.now()),
    outgoing: from.toLowerCase() === ownAddress.toLowerCase(),
    inInbox: true,
    noise: Boolean(message.isDraft),
  };
}

/** New mail in the inbox since `cursor` (Graph's delta link), and the next one. A cursor Graph has dropped starts a fresh look back. */
export async function fetchMicrosoftMail(ownAddress: string, cursor: string | null): Promise<{ mails: IncomingMail[]; cursor: string }> {
  try {
    return await fetchSince(ownAddress, cursor);
  } catch (error) {
    if (!(error instanceof DeltaExpired) || !cursor) throw error;
    return fetchSince(ownAddress, null);
  }
}

async function fetchSince(ownAddress: string, cursor: string | null): Promise<{ mails: IncomingMail[]; cursor: string }> {
  const select = "$select=subject,internetMessageId,internetMessageHeaders,from,toRecipients,receivedDateTime,isDraft,body";
  const since = new Date(Date.now() - FIRST_LOOK_DAYS * 86_400_000).toISOString();
  let url = cursor ?? `/me/mailFolders/inbox/messages/delta?${select}&$filter=receivedDateTime+ge+${since}`;
  const mails: IncomingMail[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await graph<{ value?: GraphMessage[]; "@odata.nextLink"?: string; "@odata.deltaLink"?: string }>(url, { headers: { prefer: 'outlook.body-content-type="text", odata.maxpagesize=50' } });
    for (const message of answer.value ?? []) {
      const mail = graphToIncoming(message, ownAddress);
      if (mail) mails.push(mail);
    }
    if (answer["@odata.deltaLink"]) return { mails, cursor: answer["@odata.deltaLink"] };
    if (!answer["@odata.nextLink"]) break;
    url = answer["@odata.nextLink"];
  }
  // More than a check's worth: carry on from here next time.
  return { mails, cursor: url };
}

/** Sends `mail` as MIME, so it's the same message SMTP and Gmail send. Microsoft keeps a copy in Sent Items. */
export async function sendMicrosoft(mail: OutgoingMail): Promise<void> {
  await graph("/me/sendMail", { method: "POST", headers: { "content-type": "text/plain" }, body: Buffer.from(buildMessage(mail), "utf8").toString("base64") });
}

/** For Test connection: a token, and one look at the inbox. Sends nothing. */
export async function testMicrosoft(): Promise<void> {
  await graph("/me/mailFolders/inbox?$select=id");
}
