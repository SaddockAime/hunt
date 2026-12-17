import { describe, expect, it, vi } from "vitest";

import { networkDetail, networkProblem, networkWords, pause, readJsonLimited, readLimited, retryAfterMs, withRetry } from "./outbound";

const failure = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(code), { code }) });

describe("networkProblem", () => {
  it("tells what a failed fetch was, from the code behind it", () => {
    expect(networkProblem(failure("ENOTFOUND"))).toEqual({ kind: "dns", code: "ENOTFOUND", maybeReceived: false });
    expect(networkProblem(failure("ECONNREFUSED"))).toEqual({ kind: "refused", code: "ECONNREFUSED", maybeReceived: false });
    expect(networkProblem(failure("CERT_HAS_EXPIRED"))).toEqual({ kind: "tls", code: "CERT_HAS_EXPIRED", maybeReceived: false });
    expect(networkProblem(failure("UND_ERR_HEADERS_TIMEOUT"))).toMatchObject({ kind: "timeout", maybeReceived: true });
    expect(networkProblem(failure("ECONNRESET"))).toMatchObject({ kind: "reset", maybeReceived: true });
    expect(networkProblem(new Error("something else"))).toEqual({ kind: "other", code: undefined, maybeReceived: true });
  });

  it("calls our own timeout a timeout, whatever the error said", () => {
    expect(networkProblem(new Error("aborted"), { timedOut: true })).toMatchObject({ kind: "timeout" });
    expect(networkProblem(Object.assign(new Error("x"), { name: "TimeoutError" }))).toMatchObject({ kind: "timeout" });
  });

  it("puts each kind into words for whoever it was talking to, and into a short log detail", () => {
    expect(networkWords(networkProblem(failure("ENOTFOUND")), "Microsoft")).toMatch(/Couldn't find Microsoft's server/);
    expect(networkWords(networkProblem(failure("ECONNREFUSED")), "Google")).toMatch(/Couldn't connect to Google/);
    expect(networkWords(networkProblem(failure("CERT_HAS_EXPIRED")), "Google")).toMatch(/certificate.*date and time/);
    expect(networkWords(networkProblem(failure("ECONNRESET")), "Google")).toMatch(/dropped/);
    expect(networkDetail(networkProblem(failure("ENOTFOUND")))).toBe("dns ENOTFOUND");
  });
});

describe("retryAfterMs", () => {
  const answer = (value?: string) => new Response("", { headers: value === undefined ? {} : { "retry-after": value } });
  it("reads seconds and dates, at most the cap", () => {
    expect(retryAfterMs(answer("3"))).toBe(3000);
    expect(retryAfterMs(answer("0"))).toBe(0);
    expect(retryAfterMs(answer("600"))).toBe(60_000);
    expect(retryAfterMs(answer("Wed, 21 Oct 2026 07:28:05 GMT"), 60_000, Date.parse("Wed, 21 Oct 2026 07:28:00 GMT"))).toBe(5000);
    expect(retryAfterMs(answer("Wed, 21 Oct 2026 07:28:05 GMT"), 60_000, Date.parse("Thu, 22 Oct 2026 07:28:00 GMT"))).toBe(0);
  });
  it("says nothing when there's nothing usable", () => {
    expect(retryAfterMs(answer())).toBeUndefined();
    expect(retryAfterMs(answer("soon"))).toBeUndefined();
    expect(retryAfterMs(answer(""))).toBeUndefined();
  });
});

describe("withRetry", () => {
  it("asks again after each delay while it can help, and throws the last error", async () => {
    const attempt = vi.fn(async () => Promise.reject(new Error("busy")));
    await expect(withRetry(attempt, { delays: [0, 0], again: () => true })).rejects.toThrow("busy");
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it("stops at once for an error that asking again can't fix, or an aborted signal", async () => {
    const attempt = vi.fn(async () => Promise.reject(new Error("no")));
    await expect(withRetry(attempt, { delays: [0, 0], again: () => false })).rejects.toThrow("no");
    expect(attempt).toHaveBeenCalledTimes(1);
    const aborted = new AbortController();
    aborted.abort();
    await expect(withRetry(attempt, { delays: [0], again: () => true, signal: aborted.signal })).rejects.toThrow("no");
  });

  it("returns what a later try returns, and waits as long as the error says", async () => {
    let tries = 0;
    const started = Date.now();
    const result = await withRetry(
      async () => {
        if (++tries < 2) throw Object.assign(new Error("slow down"), { retryAfterMs: 30 });
        return "done";
      },
      { delays: [5_000], again: () => true },
    );
    expect(result).toBe("done");
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("pause", () => {
  it("ends early when the signal aborts", async () => {
    const controller = new AbortController();
    const started = Date.now();
    const waiting = pause(5_000, controller.signal);
    controller.abort();
    await waiting;
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("readLimited and readJsonLimited", () => {
  // A body with no Content-Length, which is how a stream arrives.
  const streamed = (size: number) =>
    new Response(new ReadableStream<Uint8Array>({ start: (controller) => (controller.enqueue(new Uint8Array(size).fill(97)), controller.close()) }));

  it("reads a body within the limit, with or without a Content-Length", async () => {
    expect(await readLimited(new Response("hello"), 10)).toBe("hello");
    expect(await readLimited(streamed(5), 10)).toBe("aaaaa");
  });

  it("gives up on a body over the limit as soon as it's seen, not after it's all in memory", async () => {
    expect(await readLimited(streamed(11), 10)).toBeNull();
    const endless = new Response(new ReadableStream<Uint8Array>({ pull: (controller) => controller.enqueue(new Uint8Array(1024)) }));
    expect(await readLimited(endless, 4096)).toBeNull();
  });

  it("parses JSON, and says which way it failed", async () => {
    expect(await readJsonLimited(new Response('{"a":1}'), 100)).toEqual({ ok: true, data: { a: 1 } });
    expect(await readJsonLimited(new Response("<html>"), 100)).toEqual({ ok: false, reason: "not-json" });
    expect(await readJsonLimited(new Response('{"a":"too long for it"}'), 5)).toEqual({ ok: false, reason: "too-big" });
  });
});
