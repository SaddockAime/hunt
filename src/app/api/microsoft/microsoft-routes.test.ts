import { createHash } from "node:crypto";

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSession } from "@/lib/auth/session";
import { signState } from "@/lib/google/oauth";
import { saveMicrosoftAccount } from "@/lib/mail/account";
import { exchangeMicrosoftCode, microsoftAddress, microsoftClient } from "@/lib/mail/microsoft";

import { GET as callback } from "./callback/route";
import { GET as connect } from "./connect/route";

// hunt: connecting Outlook.com or Microsoft 365: the redirect to Microsoft's
// sign-in and the way back, with Microsoft mocked.

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40) } }));
vi.mock("@/lib/settings-data", () => ({ loadSettings: async () => ({}) }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/mail/account", () => ({ saveMicrosoftAccount: vi.fn() }));
vi.mock("@/lib/mail/microsoft", async (original) => ({
  ...(await original<typeof import("@/lib/mail/microsoft")>()),
  microsoftClient: vi.fn(),
  exchangeMicrosoftCode: vi.fn(),
  microsoftAddress: vi.fn(),
}));

const origin = "http://localhost:3000";
const request = (path: string, headers: Record<string, string> = {}) => new NextRequest(`${origin}${path}`, { headers: { host: "localhost:3000", ...headers } });
const fromThisBrowser = { cookie: "hunt_microsoft_pkce=the-verifier" };

beforeEach(() => {
  vi.mocked(getSession).mockResolvedValue({ persistent: false, issuedAt: new Date(), expiresAt: new Date() });
  vi.mocked(microsoftClient).mockResolvedValue({ id: "app-id", secret: "app-secret" });
  vi.mocked(saveMicrosoftAccount).mockReset().mockResolvedValue();
  vi.mocked(exchangeMicrosoftCode).mockReset().mockResolvedValue({ access_token: "a", expires_in: 3600, refresh_token: "r", scope: "Mail.Read Mail.Send" });
  vi.mocked(microsoftAddress).mockReset().mockResolvedValue("jane@outlook.com");
});

describe("GET /api/microsoft/connect", () => {
  it("sends the browser to Microsoft's sign-in for reading and sending mail, with PKCE", async () => {
    const response = await connect(request("/api/microsoft/connect"), undefined);
    const url = new URL(response.headers.get("location")!);
    expect(url.host).toBe("login.microsoftonline.com");
    expect(url.searchParams.get("client_id")).toBe("app-id");
    expect(url.searchParams.get("redirect_uri")).toBe(`${origin}/api/microsoft/callback`);
    expect(url.searchParams.get("scope")).toBe("openid email offline_access User.Read Mail.Read Mail.Send");
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/Path=\/api\/microsoft\/callback/);
    expect(cookie).toMatch(/HttpOnly/i);
    const verifier = /^hunt_microsoft_pkce=([\w-]+)/.exec(cookie)![1];
    expect(url.searchParams.get("code_challenge")).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });

  it("goes back to Settings when the app registration isn't entered", async () => {
    vi.mocked(microsoftClient).mockResolvedValue(null);
    const response = await connect(request("/api/microsoft/connect"), undefined);
    expect(response.headers.get("location")).toBe(`${origin}/settings?section=mailbox&microsoft=not-configured`);
  });
});

describe("GET /api/microsoft/callback", () => {
  const back = (outcome: string) => `${origin}/settings?section=mailbox&microsoft=${outcome}`;

  it("saves the account Microsoft signed in, and forgets the verifier", async () => {
    const state = await signState("/settings?section=mailbox");
    const response = await callback(request(`/api/microsoft/callback?code=c&state=${state}`, fromThisBrowser));
    expect(response.headers.get("location")).toBe(back("connected"));
    expect(exchangeMicrosoftCode).toHaveBeenCalledWith("c", `${origin}/api/microsoft/callback`, "the-verifier");
    expect(saveMicrosoftAccount).toHaveBeenCalledWith({ email: "jane@outlook.com", refreshToken: "r", scopes: "Mail.Read Mail.Send" });
    expect(response.headers.get("set-cookie")).toMatch(/hunt_microsoft_pkce=;/);
  });

  it("refuses a state hunt didn't sign, another browser, and a denied sign-in", async () => {
    expect((await callback(request("/api/microsoft/callback?code=c&state=forged", fromThisBrowser))).headers.get("location")).toBe(back("expired"));
    const state = await signState("/settings?section=mailbox");
    expect((await callback(request(`/api/microsoft/callback?code=c&state=${state}`))).headers.get("location")).toBe(back("expired"));
    expect((await callback(request(`/api/microsoft/callback?error=access_denied&state=${state}`, fromThisBrowser))).headers.get("location")).toBe(back("denied"));
    expect(saveMicrosoftAccount).not.toHaveBeenCalled();
  });

  it("sends a browser without a session to sign in first", async () => {
    vi.mocked(getSession).mockResolvedValue(null);
    const response = await callback(request("/api/microsoft/callback?code=c&state=x", fromThisBrowser));
    expect(response.headers.get("location")).toBe(`${origin}/login`);
  });

  it("fails without a refresh token, since hunt couldn't check mail later", async () => {
    vi.mocked(exchangeMicrosoftCode).mockResolvedValue({ access_token: "a", expires_in: 3600, scope: "" });
    const state = await signState("/settings?section=mailbox");
    expect((await callback(request(`/api/microsoft/callback?code=c&state=${state}`, fromThisBrowser))).headers.get("location")).toBe(back("failed"));
  });
});
