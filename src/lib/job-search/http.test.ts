import { afterEach, describe, expect, it, vi } from "vitest";

import { json, stubFetch } from "@/lib/ai/test-http";

import { readRetry, requestJson, statusFailure } from "./http";

const url = new URL("https://jobs.example/api/search?q=designer");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("requestJson", () => {
  it("returns the parsed answer and asks for JSON", async () => {
    const requests = stubFetch(() => json({ ok: true }));
    expect(await requestJson("JSEARCH", url, { headers: { "x-api-key": "k" } })).toEqual({ ok: true });
    expect(requests[0].headers.get("accept")).toBe("application/json");
    expect(requests[0].headers.get("x-api-key")).toBe("k");
  });

  it("names the path and status for the log, never the search", async () => {
    stubFetch(() => json({}, { status: 500 }));
    await expect(requestJson("ADZUNA", url)).rejects.toMatchObject({ problem: "unavailable", detail: "ADZUNA: /api/search: HTTP 500" });
  });

  it("says the source changed when the answer isn't JSON", async () => {
    stubFetch(() => new Response("<html>Moved</html>", { status: 200 }));
    await expect(requestJson("ARBEITSAGENTUR", url)).rejects.toMatchObject({ problem: "changed", detail: "ARBEITSAGENTUR: /api/search: not JSON" });
  });

  it("refuses answers over 5 MB", async () => {
    const chunk = new Uint8Array(1024 * 1024).fill(32);
    stubFetch(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              for (let index = 0; index < 6; index++) controller.enqueue(chunk);
              controller.close();
            },
          }),
        ),
    );
    await expect(requestJson("JSEARCH", url)).rejects.toMatchObject({ problem: "changed", detail: expect.stringContaining("answer over") });
  });

  it("reads an empty body as empty, which isn't JSON", async () => {
    stubFetch(() => new Response(null, { status: 200 }));
    await expect(requestJson("JSEARCH", url)).rejects.toMatchObject({ problem: "changed" });
  });

  it("says it timed out when the source takes too long", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    stubFetch((_, signal) => Promise.reject(signal?.reason ?? new Error("aborted")));
    await expect(requestJson("JSEARCH", url)).rejects.toMatchObject({ problem: "timeout", message: "JSearch took too long to answer. Try again in a minute.", detail: "JSEARCH: /api/search: timed out" });
  });

  it("gives a source 10 seconds unless it asks for longer (#231)", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    stubFetch(() => json({ ok: true }));
    await requestJson("ADZUNA", url);
    await requestJson("JSEARCH", url, { timeoutMs: 45_000 });
    expect(timeout.mock.calls).toEqual([[10_000], [45_000]]);
  });

  it("gives up when the caller does, however long it would wait", async () => {
    const caller = new AbortController();
    caller.abort();
    stubFetch((_, signal) => Promise.reject(signal?.reason ?? new Error("aborted")));
    await expect(requestJson("JSEARCH", url, { signal: caller.signal, timeoutMs: 45_000 })).rejects.toMatchObject({
      problem: "unavailable",
      detail: "JSEARCH: /api/search: request failed",
    });
  });
});

describe("when a source says no", () => {
  const answer = (status: number, headers: Record<string, string> = {}) => new Response("", { status, headers });

  it("tells a pause from a used-up plan: a short Retry-After is a pause, with its wait in the message; none, or a long one, is the quota", async () => {
    stubFetch(() => answer(429, { "retry-after": "30" }));
    await expect(requestJson("ADZUNA", url)).rejects.toMatchObject({ problem: "rate-limited", retryAfterMs: 30_000, message: "Adzuna is limiting searches right now. Try again in about 30 seconds." });
    stubFetch(() => answer(429, { "retry-after": "3600" }));
    await expect(requestJson("ADZUNA", url)).rejects.toMatchObject({ problem: "quota" });
    stubFetch(() => answer(429));
    await expect(requestJson("ADZUNA", url)).rejects.toMatchObject({ problem: "quota", message: expect.stringContaining("used up your Adzuna searches") });
  });

  it("says a wait in the unit a person would", () => {
    const wait = (seconds: string) => statusFailure(answer(429, { "retry-after": seconds }))!;
    expect(wait("90").problem).toBe("rate-limited");
    expect(wait("90").transient).toBe(false);
    expect(wait("3").transient).toBe(true);
    expect(wait("301").problem).toBe("quota");
  });

  it("asks a read once more after a gateway error or a dropped connection, and gives the answer when it comes", async () => {
    readRetry.delaysMs = [1];
    try {
      let tries = 0;
      const requests = stubFetch(() => (++tries === 1 ? answer(503) : json({ ok: true })));
      await expect(requestJson("JSEARCH", url)).resolves.toEqual({ ok: true });
      expect(requests).toHaveLength(2);
      tries = 0;
      stubFetch(() => (++tries === 1 ? Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("reset"), { code: "ECONNRESET" }) })) : json({ ok: true })));
      await expect(requestJson("JSEARCH", url)).resolves.toEqual({ ok: true });
    } finally {
      readRetry.delaysMs = [];
    }
  });

  it("asks only once more, and not at all after a 500, a 404, a timeout or a wrong key", async () => {
    readRetry.delaysMs = [1];
    try {
      for (const status of [500, 404, 401]) {
        const requests = stubFetch(() => answer(status));
        await expect(requestJson("JSEARCH", url)).rejects.toBeInstanceOf(Error);
        expect(requests).toHaveLength(1);
      }
      const requests = stubFetch(() => answer(503));
      await expect(requestJson("JSEARCH", url)).rejects.toMatchObject({ problem: "unavailable" });
      expect(requests).toHaveLength(2);
    } finally {
      readRetry.delaysMs = [];
    }
  });
});
