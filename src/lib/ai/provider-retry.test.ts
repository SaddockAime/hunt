import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AiError } from "./errors";
import { BaseProvider, busyRetry, type ChatAnswer, type ChatCall } from "./provider";

// BaseProvider's own handling of a busy provider and of an answer that hit its limit, with a provider whose chat() is scripted.

class Scripted extends BaseProvider {
  readonly kind = "MOCK" as const;
  calls: number[] = [];
  constructor(private readonly script: (attempt: number, call: ChatCall) => ChatAnswer | AiError) {
    super("model-x", 30_000);
  }
  protected async chat(call: ChatCall): Promise<ChatAnswer> {
    this.calls.push(call.maxTokens);
    const next = this.script(this.calls.length, call);
    if (next instanceof AiError) throw next;
    return next;
  }
  protected async fetchModels(): Promise<string[]> {
    return [];
  }
}

const ask = { task: "test" as never, system: "s", messages: [{ role: "user" as const, content: "hi" }] };
const done = (text: string): ChatAnswer => ({ text, cutOff: false });

beforeEach(() => {
  busyRetry.delaysMs = [10, 10];
});
afterEach(() => {
  busyRetry.delaysMs = [];
});

describe("a busy provider", () => {
  it.each(["busy", "rate-limited", "provider"] as const)("is asked again after a %s answer, and the task goes through", async (kind) => {
    const provider = new Scripted((attempt) => (attempt < 3 ? AiError.of(kind, "503", 503) : done("fine")));
    await expect(provider.complete(ask)).resolves.toBe("fine");
    expect(provider.calls).toHaveLength(3);
  });

  it("doesn't wait out a provider's 400 or a refusal: the same question gets the same answer", async () => {
    for (const error of [AiError.of("provider", "Error 400", 400), AiError.of("provider", "refusal")]) {
      const provider = new Scripted(() => error);
      await expect(provider.complete(ask)).rejects.toMatchObject({ kind: "provider" });
      expect(provider.calls).toHaveLength(1);
    }
  });

  it("gives up after the last try with the provider's own error", async () => {
    const provider = new Scripted(() => AiError.of("busy", "529"));
    await expect(provider.complete(ask)).rejects.toMatchObject({ kind: "busy" });
    expect(provider.calls).toHaveLength(3);
  });

  it.each(["quota", "auth", "model", "timeout", "unreachable"] as const)("is not asked again after a %s answer, which waiting can't fix", async (kind) => {
    const provider = new Scripted(() => (kind === "model" ? AiError.unknownModel("model-x") : AiError.of(kind)));
    await expect(provider.complete(ask)).rejects.toMatchObject({ kind });
    expect(provider.calls).toHaveLength(1);
  });

  it("stops asking when the task is cancelled", async () => {
    const stop = new AbortController();
    const provider = new Scripted(() => {
      stop.abort();
      return AiError.of("busy");
    });
    await expect(provider.complete({ ...ask, signal: stop.signal })).rejects.toBeInstanceOf(AiError);
    expect(provider.calls).toHaveLength(1);
  });
});

describe("prose that hit its limit", () => {
  it("is asked for again with twice the room, and the whole answer is used", async () => {
    const provider = new Scripted((attempt) => (attempt === 1 ? { text: "Dear team, I am wri", cutOff: true } : done("Dear team, I am writing to apply.")));
    await expect(provider.complete({ ...ask, maxTokens: 1000 })).resolves.toBe("Dear team, I am writing to apply.");
    expect(provider.calls).toEqual([1000, 2000]);
  });

  it("is an error when it's still cut off, not half a letter taken for a whole one", async () => {
    const provider = new Scripted(() => ({ text: "Dear team, I am wri", cutOff: true }));
    await expect(provider.complete(ask)).rejects.toMatchObject({ kind: "cut-off" });
    expect(provider.calls).toHaveLength(2);
  });

  it("isn't asked for again as JSON, which would only be cut off at the same place", async () => {
    const { z } = await import("zod");
    const provider = new Scripted(() => ({ text: '{"a": "x', cutOff: true }));
    await expect(provider.complete({ ...ask, schema: z.object({ a: z.string() }) })).rejects.toMatchObject({ kind: "cut-off" });
    expect(provider.calls).toHaveLength(1);
  });

  it("doesn't fail a connection check for a model that thinks out loud", async () => {
    const provider = new Scripted(() => ({ text: "Let me think", cutOff: true }));
    await expect(provider.test()).resolves.toMatchObject({ model: "model-x" });
  });
});
