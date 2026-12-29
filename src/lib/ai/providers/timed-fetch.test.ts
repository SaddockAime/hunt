import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { AiError, toAiError } from "../errors";

import { AnthropicProvider } from "./anthropic";
import { OpenAICompatibleProvider } from "./openai-compatible";
import { timedFetch } from "./timed-fetch";

// The real timedFetch, which src/test/setup-ai-fetch.ts swaps for the global fetch elsewhere.
vi.unmock("@/lib/ai/providers/timed-fetch");
// The server below is on this computer, which only HUNT_ALLOW_LOCAL_AI lets an AI request reach.
const config = vi.hoisted(() => ({ HUNT_ALLOW_LOCAL_AI: "1" as string | undefined }));
vi.mock("@/lib/env", () => ({ env: config }));

/** What each SDK expects back, after `delay` ms without a word: the headers come with the answer, as for a call that doesn't stream. */
const ANSWERS: Record<string, unknown> = {
  "/v1/chat/completions": { id: "c", object: "chat.completion", created: 0, model: "m", choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }] },
  "/v1/messages": { id: "msg", type: "message", role: "assistant", model: "m", content: [{ type: "text", text: "OK" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } },
};

let delay = 0;
let address = "";
const server = createServer((request: IncomingMessage, response: ServerResponse) => {
  request.resume();
  setTimeout(() => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(ANSWERS[new URL(request.url ?? "/", "http://x").pathname] ?? { ok: true }));
  }, delay);
});

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const ask = { task: "connection-check" as const, system: "Answer OK.", messages: [{ role: "user" as const, content: "Hi" }] };

describe("timedFetch (#228)", () => {
  it("waits for the headers as long as the provider's timeout says, not undici's own five minutes", async () => {
    delay = 1_500;
    const failure = await timedFetch(200)(`${address}/slow`).catch((reason: unknown) => reason);
    // undici's default would wait 300 s; this one gave up after 1.2.
    expect((failure as Error & { cause?: { code?: string } }).cause?.code).toBe("UND_ERR_HEADERS_TIMEOUT");
    expect(toAiError(failure, { model: "m" })).toMatchObject({ kind: "timeout", detail: "UND_ERR_HEADERS_TIMEOUT" });
    expect(await (await timedFetch(2_000)(`${address}/slow`)).json()).toEqual({ ok: true });
  });

  it("serves each SDK, with and without a key, so a slow answer still comes back", async () => {
    delay = 300;
    const providers = [
      new OpenAICompatibleProvider("OPENAI", `${address}/v1`, null, "m", 5_000),
      new OpenAICompatibleProvider("OPENAI", `${address}/v1`, "sk-test", "m", 5_000),
      new AnthropicProvider(address, "sk-ant-test", "m", 5_000),
    ];
    for (const provider of providers) expect(await provider.complete(ask), provider.kind).toBe("OK");
  });

  it("still says the model took too long when the provider's own timeout runs out first", async () => {
    delay = 1_500;
    const failure = await new OpenAICompatibleProvider("OPENAI", `${address}/v1`, null, "m", 300).complete(ask).catch((reason: unknown) => reason);
    expect(failure).toBeInstanceOf(AiError);
    expect((failure as AiError).kind).toBe("timeout");
  });
});

describe("an AI address on this computer or its network", () => {
  afterEach(() => void (config.HUNT_ALLOW_LOCAL_AI = "1"));

  it("is refused unless HUNT_ALLOW_LOCAL_AI is set, however it's written", async () => {
    delay = 0;
    config.HUNT_ALLOW_LOCAL_AI = undefined;
    const { port } = new URL(address);
    // A limit of its own, so no connection made while local addresses were allowed is reused.
    const fetch = timedFetch(7_000);
    for (const host of ["127.0.0.1", "[::1]", "[::ffff:127.0.0.1]", "2130706433", "10.0.0.1", "192.168.1.20", "169.254.169.254"]) {
      await expect(fetch(`http://${host}:${port}/x`), host).rejects.toThrow("hunt doesn't connect to addresses on its own network.");
    }
    // A name is refused by what it looks up to.
    const failure = await fetch(`http://localhost:${port}/x`).catch((reason: unknown) => reason);
    expect((failure as Error & { cause?: { code?: string } }).cause?.code).toBe("EPRIVATE");
  });

  it("is reached once it's set", async () => {
    delay = 0;
    expect(await (await timedFetch(8_000)(`${address}/x`)).json()).toEqual({ ok: true });
  });
});
