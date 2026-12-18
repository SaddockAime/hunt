import { describe, expect, it } from "vitest";

import { AiError, failsEveryCall, toAiError } from "./errors";

const fail = (status: number, extra: Record<string, unknown> = {}) => toAiError(Object.assign(new Error(String(extra.message ?? "")), { status, name: "APIError", ...extra }), { model: "m" });

describe("toAiError", () => {
  it("says a key the provider refused is the key's problem", () => {
    expect(fail(401)).toMatchObject({ kind: "auth" });
    expect(fail(403)).toMatchObject({ kind: "auth" });
    expect(fail(401).message).toMatch(/key/);
  });

  it("tells running out of credit from being rate limited: only the first can't be waited out", () => {
    // OpenAI: 429 with the type or code `insufficient_quota`.
    expect(fail(429, { code: "insufficient_quota" })).toMatchObject({ kind: "quota" });
    expect(fail(429, { type: "insufficient_quota" })).toMatchObject({ kind: "quota" });
    // Anthropic: a 400 whose message names the balance.
    expect(fail(400, { message: "Your credit balance is too low to access the Anthropic API." })).toMatchObject({ kind: "quota" });
    expect(fail(402)).toMatchObject({ kind: "quota" });
    expect(fail(429)).toMatchObject({ kind: "rate-limited" });
    expect(fail(429, { code: "rate_limit_exceeded" })).toMatchObject({ kind: "rate-limited" });
    expect(fail(402).message).toMatch(/credit/);
    expect(fail(402).message).not.toMatch(/wait a minute/i);
  });

  it("keeps a plain 400 apart from a billing one", () => {
    expect(fail(400, { message: "messages: text content blocks must be non-empty" })).toMatchObject({ kind: "provider", status: 400 });
    expect(fail(400, { message: "prompt is too long: 250000 tokens > 200000 maximum" })).toMatchObject({ kind: "too-long" });
  });

  it("calls a provider that is slow or behind a failing gateway busy, not a mystery: 408, 502, 503, 504, 529", () => {
    for (const status of [408, 502, 503, 504, 529]) expect(fail(status)).toMatchObject({ kind: "busy" });
    expect(fail(500)).toMatchObject({ kind: "provider", status: 500 });
  });

  it("says a 404 may be the address as well as the model", () => {
    const error = fail(404);
    expect(error.kind).toBe("model");
    expect(error.message).toMatch(/address/);
  });

  it("never lets a provider's own text reach the message or the log detail", () => {
    const error = fail(429, { message: "Incorrect API key provided: sk-live-12345", code: "insufficient_quota" });
    expect(error.message).not.toContain("sk-live");
    expect(error.detail).not.toContain("sk-live");
  });

  it("returns an AiError as it is", () => {
    const original = AiError.of("quota");
    expect(toAiError(original, { model: "m" })).toBe(original);
  });
});

describe("failsEveryCall", () => {
  it("is true for what the next call would hit too: a refused key, no model, no credit, no setup, no server", () => {
    for (const kind of ["auth", "quota", "unreachable"] as const) expect(failsEveryCall(AiError.of(kind))).toBe(true);
    expect(failsEveryCall(AiError.unknownModel("x"))).toBe(true);
    expect(failsEveryCall(AiError.config("Choose a model."))).toBe(true);
  });

  it("is false for what may pass or belongs to one item: busy, rate limited, a bad answer, a long text, and anything that isn't an AiError", () => {
    for (const kind of ["busy", "rate-limited", "timeout", "invalid-output", "cut-off", "too-long", "provider", "not-posting"] as const) expect(failsEveryCall(AiError.of(kind))).toBe(false);
    expect(failsEveryCall(new Error("x"))).toBe(false);
  });
});
