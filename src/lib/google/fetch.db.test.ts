import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

// googleFetch against a test database, with Google answered by a fake fetch:
// what it retries, what it calls revoked, and what it says when a send's
// answer never came.

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40), DOSSIER_GOOGLE_CLIENT_ID: "client", DOSSIER_GOOGLE_CLIENT_SECRET: "secret", DOSSIER_DATA_DIR: "/tmp" } }));

import { encryptSecret, GOOGLE_TOKEN } from "@/lib/secrets";

import { disconnectGoogle, googleFetch } from "./account";
import { callbackOutcome, GoogleError } from "./errors";
import { exchangeCode, refreshAccessToken, revokeToken } from "./oauth";

const prisma = () => db.client!;
const scopes = "openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy";
const API = "https://gmail.googleapis.com/gmail/v1/users/me/profile";
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const failure = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const tokenAnswer = () => ok({ access_token: `access-${++tokens}`, expires_in: 3600, scope: "" });
let tokens = 0;

const stub = (handler: (url: string, init?: RequestInit) => Response | Promise<Response>) => vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => handler(String(url), init)));
const apiCalls = () => vi.mocked(fetch).mock.calls.filter(([url]) => !String(url).includes("oauth2.googleapis.com"));
const fetchFailure = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(code), { code }) });

beforeEach(async () => {
  tokens = 0;
  (globalThis as { googleTokens?: Map<string, unknown> }).googleTokens?.clear();
  await resetDatabase(prisma());
  await prisma().googleAccount.create({ data: { email: "jane@gmail.com", refreshTokenEnc: encryptSecret(GOOGLE_TOKEN, "refresh", "s".repeat(40)), scopes } });
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => prisma().$disconnect());

describe("googleFetch", () => {
  it("tries once more with a fresh token on a 401 before calling the access revoked", async () => {
    let calls = 0;
    stub((url) => (url.includes("oauth2.googleapis.com") ? tokenAnswer() : ++calls === 1 ? failure(401) : ok({ historyId: "1" })));
    await expect(googleFetch("read", API)).resolves.toEqual({ historyId: "1" });
    // The second try carried the second token.
    expect((apiCalls()[1][1]?.headers as Record<string, string>).authorization).toBe("Bearer access-2");
  });

  it("calls the access revoked when a fresh token is refused too, without marking the account", async () => {
    stub((url) => (url.includes("oauth2.googleapis.com") ? tokenAnswer() : failure(401)));
    await expect(googleFetch("read", API)).rejects.toMatchObject({ problem: "revoked", status: 401 });
    expect(apiCalls()).toHaveLength(2);
    // Only Google refusing the refresh token itself takes the access away.
    expect((await prisma().googleAccount.findUniqueOrThrow({ where: { id: "google" } })).refreshTokenEnc).not.toBe("");
  });

  it("asks a read again after a dropped connection, when it's allowed to retry", async () => {
    let calls = 0;
    stub((url) => {
      if (url.includes("oauth2.googleapis.com")) return tokenAnswer();
      if (++calls === 1) throw fetchFailure("ECONNRESET");
      return ok({ historyId: "2" });
    });
    await expect(googleFetch("read", API, { retry: true })).resolves.toEqual({ historyId: "2" });
    expect(calls).toBe(2);
  });

  it("says what failed to connect, in words: a name that doesn't resolve, a timeout", async () => {
    stub((url) => {
      if (url.includes("oauth2.googleapis.com")) return tokenAnswer();
      throw fetchFailure("ENOTFOUND");
    });
    await expect(googleFetch("read", API)).rejects.toMatchObject({ message: expect.stringContaining("Couldn't find Google's server"), detail: expect.stringContaining("dns ENOTFOUND") });
    stub((url) => {
      if (url.includes("oauth2.googleapis.com")) return tokenAnswer();
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    });
    await expect(googleFetch("read", API)).rejects.toMatchObject({ message: expect.stringContaining("took too long") });
  });

  it("never sends twice: a send that timed out says it may have gone out, and isn't asked again even with retry", async () => {
    stub((url) => {
      if (url.includes("oauth2.googleapis.com")) return tokenAnswer();
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    });
    const error = await googleFetch("send", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", body: { raw: "x" }, retry: true }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GoogleError);
    expect((error as GoogleError).message).toContain("Check your Sent folder");
    expect((error as GoogleError).flags.maybeSent).toBe(true);
    expect(apiCalls()).toHaveLength(1);
  });

  it("says a send that never reached Google didn't go out", async () => {
    stub((url) => {
      if (url.includes("oauth2.googleapis.com")) return tokenAnswer();
      throw fetchFailure("ECONNREFUSED");
    });
    const error = (await googleFetch("send", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", body: { raw: "x" } }).catch((e: unknown) => e)) as GoogleError;
    expect(error.message).toContain("Couldn't connect to Google");
    expect(error.flags.maybeSent).toBe(false);
  });

  it("says when the API is switched off in the user's Cloud project, which is a step to take, not a permission", async () => {
    stub((url) => (url.includes("oauth2.googleapis.com") ? tokenAnswer() : failure(403, { error: { code: 403, errors: [{ reason: "accessNotConfigured" }] } })));
    await expect(googleFetch("read", API)).rejects.toMatchObject({ problem: "rejected", message: expect.stringMatching(/Gmail API isn't turned on in your Google Cloud project/) });
    stub((url) => (url.includes("oauth2.googleapis.com") ? tokenAnswer() : failure(403, { error: { code: 403, status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } })));
    await expect(googleFetch("calendar", "https://www.googleapis.com/calendar/v3/calendars/primary/events")).rejects.toMatchObject({ message: expect.stringContaining("Google Calendar API isn't turned on") });
  });

  it("keeps a missing permission a permission", async () => {
    stub((url) => (url.includes("oauth2.googleapis.com") ? tokenAnswer() : failure(403, { error: { code: 403, errors: [{ reason: "insufficientPermissions" }] } })));
    await expect(googleFetch("read", API)).rejects.toMatchObject({ problem: "scope" });
  });

  it("reads the answer as it arrives, so an answer over the limit is refused without a Content-Length", async () => {
    const big = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(1024 * 1024).fill(97));
      },
    });
    // 31 MB is read at most as far as the limit (30 MB), then the stream is cancelled.
    stub((url) => (url.includes("oauth2.googleapis.com") ? tokenAnswer() : new Response(big, { status: 200 })));
    await expect(googleFetch("read", API)).rejects.toMatchObject({ message: "Google's answer was too big." });
  });
});

describe("the token endpoint", () => {
  const tokenFailure = (status: number, body: unknown, headers: Record<string, string> = {}) => stub(() => failure(status, body, headers));

  it("calls a busy Google busy, with its wait, not a wrong secret", async () => {
    tokenFailure(503, { error: "backend_error" });
    await expect(refreshAccessToken("refresh")).rejects.toMatchObject({ problem: "unavailable", status: 503, message: expect.stringContaining("sign-in service had a problem"), flags: { transient: true } });
    tokenFailure(429, {}, { "retry-after": "7" });
    await expect(refreshAccessToken("refresh")).rejects.toMatchObject({ problem: "unavailable", retryAfterMs: 7000 });
  });

  it("says when the access was taken back, and when the redirect address isn't registered", async () => {
    tokenFailure(400, { error: "invalid_grant" });
    await expect(refreshAccessToken("refresh")).rejects.toMatchObject({ problem: "revoked" });
    tokenFailure(400, { error: "redirect_uri_mismatch" });
    const mismatch = (await exchangeCode("code", "https://hunt.example/api/google/callback", "verifier").catch((error: unknown) => error)) as GoogleError;
    expect(mismatch).toMatchObject({ problem: "redirect", message: expect.stringContaining("redirect address") });
    expect(callbackOutcome(mismatch)).toBe("redirect");
  });

  it("blames the client ID and secret only when Google refuses them", async () => {
    tokenFailure(401, { error: "invalid_client" });
    const refused = (await exchangeCode("code", "https://hunt.example/api/google/callback", "verifier").catch((error: unknown) => error)) as GoogleError;
    expect(refused).toMatchObject({ problem: "rejected" });
    expect(callbackOutcome(refused)).toBe("rejected");
  });

  it("says so when Google can't be reached at all", async () => {
    stub(() => {
      throw fetchFailure("ENOTFOUND");
    });
    const error = (await refreshAccessToken("refresh").catch((caught: unknown) => caught)) as GoogleError;
    expect(error).toMatchObject({ problem: "unavailable", flags: { transient: true } });
    expect(callbackOutcome(error)).toBe("unavailable");
    expect(callbackOutcome(new GoogleError("scope", "x"))).toBe("failed");
  });
});

describe("taking the access back", () => {
  it("says whether Google took it", async () => {
    stub(() => ok({}));
    await expect(revokeToken("t")).resolves.toBe(true);
    // 400: a token Google no longer has is as good as revoked.
    stub(() => failure(400, { error: "invalid_token" }));
    await expect(revokeToken("t")).resolves.toBe(true);
    stub(() => failure(500));
    await expect(revokeToken("t")).resolves.toBe(false);
    stub(() => {
      throw fetchFailure("ETIMEDOUT");
    });
    await expect(revokeToken("t")).resolves.toBe(false);
  });

  it("forgets the account either way, and reports whether Google was asked", async () => {
    stub(() => failure(503));
    await expect(disconnectGoogle()).resolves.toBe(false);
    expect(await prisma().googleAccount.count()).toBe(0);
    await expect(disconnectGoogle()).resolves.toBe(true);
  });
});
