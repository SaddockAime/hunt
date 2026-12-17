import { afterEach, describe, expect, it, vi } from "vitest";

import { callAction, describeCallFailure, isNavigation } from "./call-action";
import { messages } from "./messages";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("describeCallFailure", () => {
  it("says so when nothing answered", () => {
    expect(describeCallFailure(new TypeError("Failed to fetch"))).toBe(messages.offline);
    expect(describeCallFailure(new TypeError("Load failed"))).toBe(messages.offline);
    expect(describeCallFailure(new Error("NetworkError when attempting to fetch resource."))).toBe(messages.offline);
    vi.stubGlobal("navigator", { onLine: false });
    expect(describeCallFailure(new Error("anything"))).toBe(messages.offline);
  });

  it("says to reload when the page is older than the server's build", () => {
    expect(describeCallFailure(new Error('Failed to find Server Action "40abc". This request might be from an older or newer deployment.'))).toBe(messages.updated);
  });

  it("doesn't call a bug the connection", () => {
    expect(describeCallFailure(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(messages.unexpected);
    expect(describeCallFailure("a string")).toBe(messages.unexpected);
  });
});

describe("callAction", () => {
  it("gives a result as it is", async () => {
    const result = { ok: true as const, data: 1 };
    await expect(callAction(async () => result)).resolves.toBe(result);
  });

  it("turns a call that threw into a failed result, so the busy state can end", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(callAction(async () => Promise.reject(new TypeError("Failed to fetch")))).resolves.toEqual({ ok: false, error: messages.offline });
  });

  it("lets a redirect carry on to Next", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login;307;" });
    expect(isNavigation(redirect)).toBe(true);
    await expect(callAction(async () => Promise.reject(redirect))).rejects.toBe(redirect);
  });
});
