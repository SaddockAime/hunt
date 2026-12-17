import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch, apiJson } from "./api-fetch";
import { messages } from "./messages";

const answer = (body: BodyInit | null, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

afterEach(() => vi.unstubAllGlobals());

describe("apiFetch", () => {
  it("gives the response of one that worked", async () => {
    answer("ok");
    const result = await apiFetch("/api/x");
    expect(result.ok && (await result.response.text())).toBe("ok");
  });

  it("says so when nothing answered, with no status", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await apiFetch("/api/x")).toEqual({ ok: false, error: messages.offline, status: null });
  });

  it("uses the route's own message when it has one", async () => {
    answer(JSON.stringify({ error: "That file is over 5 MB." }), 413);
    expect(await apiFetch("/api/x")).toEqual({ ok: false, error: "That file is over 5 MB.", status: 413 });
  });

  it("puts a status without a message into words: signed out, too big, too many, a server error", async () => {
    for (const [status, text] of [
      [401, messages.signedOut],
      [413, "That file is too big for this server to accept."],
      [429, "Too many requests. Wait a moment and try again."],
      [502, messages.unexpected],
    ] as const) {
      // A proxy's error page isn't JSON.
      answer("<html>Bad gateway</html>", status);
      expect(await apiFetch("/api/x")).toEqual({ ok: false, error: text, status });
    }
  });
});

describe("apiJson", () => {
  it("reads the JSON", async () => {
    answer(JSON.stringify({ url: "/api/downloads/1" }));
    const result = await apiJson<{ url: string }>("/api/x");
    expect(result.ok && result.data).toEqual({ url: "/api/downloads/1" });
  });

  it("calls an answer that isn't JSON unexpected, not offline", async () => {
    answer("<html>login</html>");
    expect(await apiJson("/api/x")).toEqual({ ok: false, error: messages.unexpected, status: 200 });
  });
});
