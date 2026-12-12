import { beforeEach, describe, expect, it, vi } from "vitest";

// hunt: Microsoft Graph with a fake fetch: the token, the inbox check and
// its cursor, sending, and what each refusal says.

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40) } }));
const settings = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/lib/settings-data", () => ({ loadSettings: async () => settings.current }));
const account = vi.hoisted(() => ({ current: null as { kind: string; email: string } | null, saved: [] as string[] }));
vi.mock("./account", () => ({
  loadMailAccount: async () => account.current,
  mailSecret: () => "refresh-1",
  updateMailSecret: async (secret: string) => void account.saved.push(secret),
}));

import { encryptSecret, MICROSOFT_CLIENT_SECRET } from "@/lib/secrets";

import { exchangeMicrosoftCode, fetchMicrosoftMail, forgetMicrosoftToken, microsoftAddress, microsoftClient, sendMicrosoft, testMicrosoft } from "./microsoft";

type Call = { url: string; method: string; body: string; headers: Record<string, string> };
let calls: Call[] = [];
let answers: Record<string, (call: Call) => Response> = {};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const message = (id: string) => ({ id, subject: `Mail ${id}`, internetMessageId: `<${id}@northwind.example>`, from: { emailAddress: { address: "a.keller@northwind.example" } }, receivedDateTime: "2026-12-10T09:00:00Z", body: { contentType: "text", content: "Hello" } });

beforeEach(() => {
  calls = [];
  answers = { token: () => json({ access_token: "access-1", expires_in: 3600, refresh_token: "refresh-2" }) };
  settings.current = { microsoftClientId: "app", microsoftClientSecretEnc: encryptSecret(MICROSOFT_CLIENT_SECRET, "client-secret") };
  account.current = { kind: "MICROSOFT", email: "jane@outlook.com" };
  account.saved = [];
  forgetMicrosoftToken();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const call = { url: String(url), method: init?.method ?? "GET", body: String(init?.body ?? ""), headers: (init?.headers ?? {}) as Record<string, string> };
      calls.push(call);
      const key = Object.keys(answers).find((part) => call.url.includes(part));
      return key ? answers[key](call) : new Response("", { status: 404 });
    }),
  );
});

describe("microsoftClient", () => {
  it("is there once both parts are, and not with a secret that can't be read", async () => {
    expect(await microsoftClient()).toEqual({ id: "app", secret: "client-secret" });
    settings.current = { microsoftClientId: "app" };
    expect(await microsoftClient()).toBeNull();
    settings.current = { microsoftClientId: "app", microsoftClientSecretEnc: "not-a-secret" };
    expect(await microsoftClient()).toBeNull();
  });
});

describe("the token", () => {
  it("trades the callback's code with the PKCE verifier", async () => {
    const tokens = await exchangeMicrosoftCode("code-1", "https://hunt.example/api/microsoft/callback", "verifier-1");
    expect(tokens).toMatchObject({ access_token: "access-1", refresh_token: "refresh-2" });
    const sent = new URLSearchParams(calls[0].body);
    expect(Object.fromEntries(sent)).toMatchObject({ client_id: "app", client_secret: "client-secret", code: "code-1", grant_type: "authorization_code", code_verifier: "verifier-1" });
  });

  it("is refreshed once, kept for later calls, and Microsoft's new refresh token is saved", async () => {
    answers["/me/mailFolders/inbox?"] = () => json({ id: "inbox" });
    await testMicrosoft();
    await testMicrosoft();
    expect(calls.filter((call) => call.url.endsWith("/token"))).toHaveLength(1);
    expect(new URLSearchParams(calls[0].body).get("refresh_token")).toBe("refresh-1");
    expect(account.saved).toEqual(["refresh-2"]);
    expect(calls[1].headers.authorization).toBe("Bearer access-1");
  });

  it("says to connect again when Microsoft no longer accepts the access", async () => {
    answers.token = () => json({ error: "invalid_grant" }, 400);
    await expect(testMicrosoft()).rejects.toThrow("Connect your Microsoft account again.");
    answers.token = () => json({ error: "invalid_client" }, 401);
    await expect(testMicrosoft()).rejects.toThrow("Check the application (client) ID and secret");
    answers.token = () => json({ nothing: true });
    await expect(testMicrosoft()).rejects.toThrow("an answer hunt doesn't understand");
  });

  it("needs a Microsoft account and its app registration", async () => {
    account.current = null;
    await expect(testMicrosoft()).rejects.toThrow("Connect your Microsoft account in Settings → Mailbox first.");
    account.current = { kind: "MICROSOFT", email: "jane@outlook.com" };
    settings.current = {};
    await expect(testMicrosoft()).rejects.toThrow("Enter the Microsoft application (client) ID and secret");
    await expect(exchangeMicrosoftCode("c", "r", "v")).rejects.toThrow("first");
  });

  it("says so when Microsoft can't be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    await expect(testMicrosoft()).rejects.toThrow("Couldn't reach Microsoft.");
  });
});

describe("fetchMicrosoftMail", () => {
  it("follows the pages of the first look and keeps Graph's delta link for next time", async () => {
    answers["/messages/delta?"] = () => json({ value: [message("a"), { ...message("gone"), "@removed": {} }], "@odata.nextLink": "https://graph.microsoft.com/v1.0/next-page" });
    answers["next-page"] = () => json({ value: [message("b")], "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-1" });
    const result = await fetchMicrosoftMail("jane@outlook.com", null);
    expect(result.mails.map((mail) => mail.id)).toEqual(["ms:a", "ms:b"]);
    expect(result.cursor).toBe("https://graph.microsoft.com/v1.0/delta-1");
    expect(calls[1].url).toContain("$filter=receivedDateTime+ge+");
  });

  it("carries on from the cursor", async () => {
    answers["delta-1"] = () => json({ value: [message("c")], "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-2" });
    const result = await fetchMicrosoftMail("jane@outlook.com", "https://graph.microsoft.com/v1.0/delta-1");
    expect(result).toMatchObject({ mails: [{ id: "ms:c" }], cursor: "https://graph.microsoft.com/v1.0/delta-2" });
  });

  it("stops after a check's worth of pages, and carries on from there next time", async () => {
    let page = 0;
    answers["/messages/delta?"] = () => json({ value: [message("p0")], "@odata.nextLink": "https://graph.microsoft.com/v1.0/more-1" });
    answers["more-"] = () => json({ value: [message(`p${++page}`)], "@odata.nextLink": `https://graph.microsoft.com/v1.0/more-${page + 1}` });
    const result = await fetchMicrosoftMail("jane@outlook.com", null);
    expect(result.mails).toHaveLength(10);
    expect(result.cursor).toBe("https://graph.microsoft.com/v1.0/more-10");
  });

  it("starts a fresh look back when Graph has dropped the cursor (410), instead of failing every check", async () => {
    answers["delta-old"] = () => new Response("", { status: 410 });
    answers["/messages/delta?"] = () => json({ value: [message("d")], "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-new" });
    const result = await fetchMicrosoftMail("jane@outlook.com", "https://graph.microsoft.com/v1.0/delta-old");
    expect(result).toMatchObject({ mails: [{ id: "ms:d" }], cursor: "https://graph.microsoft.com/v1.0/delta-new" });
  });

  it.each([
    [401, "Connect your Microsoft account again."],
    [403, "allow reading and sending mail"],
    [429, "slow down"],
    [500, "Microsoft had a problem with that."],
  ])("says what a %i means", async (status, words) => {
    answers["/messages/delta?"] = () => new Response("", { status });
    await expect(fetchMicrosoftMail("jane@outlook.com", null)).rejects.toThrow(words);
  });
});

describe("sending and the address", () => {
  it("sends the message as MIME, base64, and asks who signed in", async () => {
    answers["/me/sendMail"] = () => new Response(null, { status: 202 });
    await sendMicrosoft({ from: "Jane Doe <jane@outlook.com>", to: "careers@northwind.example", subject: "Application", body: "Dear team,", messageId: "<hunt-1@outlook.com>" });
    const sent = calls.find((call) => call.url.endsWith("/me/sendMail"))!;
    expect(sent.method).toBe("POST");
    expect(Buffer.from(sent.body, "base64").toString("utf8")).toContain("Message-ID: <hunt-1@outlook.com>");

    answers["/me?"] = () => json({ mail: null, userPrincipalName: "jane@outlook.com" });
    expect(await microsoftAddress("access-9")).toBe("jane@outlook.com");
    expect(calls.at(-1)!.headers.authorization).toBe("Bearer access-9");
  });
});
