import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40) } }));
vi.mock("@/lib/settings-data", () => ({ loadSettings: async () => ({}) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { graphToIncoming, microsoftAuthorizeUrl } from "./microsoft";

// hunt: Outlook.com and Microsoft 365 through Graph: the sign-in address and
// a Graph message as the inbox check keeps it.

describe("microsoftAuthorizeUrl", () => {
  it("asks any Microsoft account for mail only, with PKCE", () => {
    const url = new URL(microsoftAuthorizeUrl({ clientId: "app", redirect: "https://hunt.example/api/microsoft/callback", state: "st", challenge: "ch" }));
    expect(url.origin + url.pathname).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "app",
      response_type: "code",
      scope: "openid email offline_access User.Read Mail.Read Mail.Send",
      state: "st",
      code_challenge: "ch",
      code_challenge_method: "S256",
    });
  });
});

describe("graphToIncoming", () => {
  const message = {
    id: "AAMkAD",
    subject: "Re: Application",
    internetMessageId: "<reply@northwind.example>",
    internetMessageHeaders: [
      { name: "In-Reply-To", value: "<hunt-1@outlook.com>" },
      { name: "References", value: "<hunt-1@outlook.com>" },
    ],
    from: { emailAddress: { name: "Anna Keller", address: "a.keller@northwind.example" } },
    toRecipients: [{ emailAddress: { name: "jane@outlook.com", address: "jane@outlook.com" } }],
    receivedDateTime: "2026-12-10T09:00:00Z",
    isDraft: false,
    body: { contentType: "html", content: "<p>Can you talk on <b>Tuesday</b>?</p>" },
  };

  it("keeps a reply in the thread of hunt's mail, by its Message-IDs", () => {
    expect(graphToIncoming(message, "Jane@Outlook.com")).toMatchObject({
      id: "ms:AAMkAD",
      threadId: "mail-thread:<hunt-1@outlook.com>",
      from: "Anna Keller <a.keller@northwind.example>",
      to: "jane@outlook.com",
      messageId: "<reply@northwind.example>",
      date: new Date("2026-12-10T09:00:00Z"),
      outgoing: false,
      noise: false,
    });
    expect(graphToIncoming(message, "jane@outlook.com")?.text).toContain("Can you talk on Tuesday?");
  });

  it("skips removed mail and mail without a Message-ID; a draft is noise", () => {
    expect(graphToIncoming({ ...message, "@removed": { reason: "deleted" } }, "jane@outlook.com")).toBeNull();
    expect(graphToIncoming({ ...message, internetMessageId: null }, "jane@outlook.com")).toBeNull();
    expect(graphToIncoming({ ...message, isDraft: true }, "jane@outlook.com")?.noise).toBe(true);
  });
});
