import { describe, expect, it } from "vitest";

import type { GoogleConnection } from "@/lib/google/account";

import { applicationSender } from "./sender";

const connected = (changes: Partial<Extract<GoogleConnection, { status: "connected" }>> = {}): GoogleConnection => ({
  status: "connected",
  email: "jane@gmail.com",
  canSend: true,
  canRead: true,
  canUseCalendar: false,
  lastSyncAt: null,
  syncProblem: null,
  signInProblem: null,
  ...changes,
});

describe("applicationSender (hunt)", () => {
  it("sends from the mailbox when it's the route", () => {
    expect(applicationSender("Jane Doe", { kind: "imap", address: "jane@example.com" }, { status: "not-configured" })).toEqual({ from: "Jane Doe <jane@example.com>", via: "imap" });
  });

  it("sends with Gmail when it's connected and may send", () => {
    expect(applicationSender("Jane Doe", { kind: "gmail", address: "jane@gmail.com" }, connected())).toEqual({ from: "Jane Doe <jane@gmail.com>" });
  });

  it("says why Gmail can't send", () => {
    expect(applicationSender("Jane", null, { status: "not-configured" })).toEqual({ from: null, reason: "not-configured" });
    expect(applicationSender("Jane", null, { status: "disconnected" })).toEqual({ from: null, reason: "not-connected" });
    expect(applicationSender("Jane", { kind: "gmail", address: "jane@gmail.com" }, connected({ canSend: false }))).toEqual({ from: null, reason: "no-permission" });
    expect(applicationSender("Jane", { kind: "gmail", address: "jane@gmail.com" }, connected({ signInProblem: "Connect again." }))).toEqual({ from: null, reason: "not-connected" });
  });
});
