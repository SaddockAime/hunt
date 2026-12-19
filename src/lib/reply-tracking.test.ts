import { describe, expect, it } from "vitest";

import { replyTracking, type TrackingInputs } from "./reply-tracking";

const gmail = { connected: true, canRead: true, email: "jane@gmail.com", problem: null };
const none = { connected: false, canRead: false, email: "", problem: null };
const base: TrackingInputs = { readOn: true, aiReady: true, google: gmail, mailbox: null };

describe("whether hunt follows replies (hunt)", () => {
  it("says so when a mailbox is read and an AI provider reads it", () => {
    const tracking = replyTracking(base);
    expect(tracking).toMatchObject({ state: "reading", fix: null });
    expect(tracking.text).toContain("Gmail (jane@gmail.com)");
    expect(tracking.text).toContain("You decide");
  });

  it("names every mailbox it reads", () => {
    expect(replyTracking({ ...base, mailbox: { kind: "microsoft", email: "jane@outlook.com", problem: null } }).text).toContain("Gmail (jane@gmail.com) and Outlook (jane@outlook.com)");
    expect(replyTracking({ ...base, google: none, mailbox: { kind: "imap", email: "jane@example.com", problem: null } }).text).toContain("your mailbox (jane@example.com)");
  });

  it("says nothing moves on its own when no mailbox is connected, and where to connect one", () => {
    const tracking = replyTracking({ ...base, google: none });
    expect(tracking).toMatchObject({ state: "off", fix: { href: "/settings?section=mailbox" } });
    expect(tracking.text).toContain("They replied");
  });

  it("doesn't count Gmail that can't read mail", () => {
    expect(replyTracking({ ...base, google: { ...gmail, canRead: false } }).state).toBe("off");
    expect(replyTracking({ ...base, google: { ...gmail, canRead: false } }).fix?.href).toBe("/settings?section=google");
  });

  it("says when reading replies is switched off", () => {
    expect(replyTracking({ ...base, readOn: false })).toMatchObject({ state: "off", text: expect.stringContaining("switched off") });
  });

  it("passes on what stops the mailbox", () => {
    const tracking = replyTracking({ ...base, google: { ...gmail, problem: "Google no longer accepts the saved access. Connect again." } });
    expect(tracking).toMatchObject({ state: "problem", fix: { href: "/settings?section=google" } });
    expect(tracking.text).toContain("Connect again.");
    expect(replyTracking({ ...base, google: none, mailbox: { kind: "imap", email: "j@x.example", problem: "refused" } }).fix?.href).toBe("/settings?section=mailbox");
  });

  it("says the mail is kept but unread without an AI provider", () => {
    expect(replyTracking({ ...base, aiReady: false })).toMatchObject({ state: "problem", fix: { href: "/settings?section=ai" }, text: expect.stringContaining("no AI provider") });
  });
});
