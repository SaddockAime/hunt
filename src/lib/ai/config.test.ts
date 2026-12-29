import { describe, expect, it, vi } from "vitest";

import { encryptApiKey } from "./api-key";
import { aiReadiness, isAiUsable, keyEnding, loadAiSettingsView, needsApiKey, resolveAiConfig, sameServer } from "./config";
import { AiError } from "./errors";
import { createProvider } from "./index";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const saved = vi.hoisted(() => ({ settings: { provider: null, baseUrl: null, model: null, apiKeyEnc: null } as Record<string, unknown> }));
vi.mock("@/lib/settings-data", () => ({ loadSettings: async () => saved.settings }));

// The user src/test/setup-user.ts runs the tests as.
const USER = "owner";
const nothingSaved = { provider: null, baseUrl: null, model: null, apiKeyEnc: null };
const keyOf = (value: string, secret?: string) => encryptApiKey(USER, value, secret);

describe("resolveAiConfig", () => {
  it("has no key and no model before anything is saved, whatever the server's environment says", () => {
    vi.stubEnv("DOSSIER_AI_PROVIDER", "anthropic");
    vi.stubEnv("DOSSIER_AI_KEY", "sk-env");
    try {
      expect(resolveAiConfig(nothingSaved, USER)).toEqual({ provider: "OPENAI", baseUrl: "https://api.openai.com/v1", model: null, apiKey: null, apiKeyProblem: null, timeoutMs: 120_000 });
      expect(resolveAiConfig({ ...nothingSaved, provider: "ANTHROPIC" }, USER).apiKey).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("takes what's saved in Settings, with the person's own key", () => {
    const config = resolveAiConfig({ provider: "OPENAI", baseUrl: "https://llm.example/v1", model: "gpt-x", apiKeyEnc: keyOf("sk-saved") }, USER);
    expect(config).toMatchObject({ provider: "OPENAI", baseUrl: "https://llm.example/v1", model: "gpt-x", apiKey: "sk-saved", timeoutMs: 120_000 });
  });

  it("knows each hosted provider's address and a default model", () => {
    expect(resolveAiConfig({ ...nothingSaved, provider: "ANTHROPIC" }, USER)).toMatchObject({ baseUrl: "https://api.anthropic.com", model: "claude-sonnet-5-5" });
    expect(resolveAiConfig({ ...nothingSaved, provider: "MISTRAL" }, USER)).toMatchObject({ baseUrl: "https://api.mistral.ai/v1", model: "mistral-small-2603" });
  });

  it("takes a timeout saved in Settings, for any provider (public issue 118)", () => {
    expect(resolveAiConfig({ ...nothingSaved, aiTimeoutSeconds: 900 }, USER).timeoutMs).toBe(900_000);
    expect(resolveAiConfig({ ...nothingSaved, provider: "ANTHROPIC", aiTimeoutSeconds: 1_200 }, USER).timeoutMs).toBe(1_200_000);
    expect(resolveAiConfig({ ...nothingSaved, aiTimeoutSeconds: null }, USER).timeoutMs).toBe(120_000);
  });

  it("can't read another person's key", () => {
    const config = resolveAiConfig({ ...nothingSaved, provider: "ANTHROPIC", apiKeyEnc: encryptApiKey("someone-else", "sk-theirs") }, USER);
    expect(config).toMatchObject({ apiKey: null, apiKeyProblem: expect.any(String) });
  });

  it("reports a saved key it can't read instead of failing", () => {
    const config = resolveAiConfig({ ...nothingSaved, provider: "ANTHROPIC", apiKeyEnc: keyOf("sk", "b".repeat(32)) }, USER);
    expect(config).toMatchObject({ apiKey: null, apiKeyProblem: expect.stringContaining("DOSSIER_SECRET") });
    expect(() => createProvider(config)).toThrow(AiError);
  });
});

describe("what Settings shows of the key", () => {
  it("is its last four characters at most, never the key", async () => {
    const stored = { provider: "OPENAI" as const, apiKeyEnc: keyOf("sk-saved-key-1234") };
    expect(keyEnding(USER, stored)).toBe("1234");
    expect(keyEnding("someone-else", stored)).toBeNull();
    expect(keyEnding(USER, { ...stored, apiKeyEnc: keyOf("short") })).toBeNull();
    saved.settings = { ...nothingSaved, ...stored, aiTimeoutSeconds: null };
    const view = await loadAiSettingsView();
    expect(view).toMatchObject({ keyState: "set", keyEnding: "1234" });
    expect(JSON.stringify(view)).not.toContain("sk-saved");
  });
});

describe("createProvider", () => {
  it("picks the implementation for the provider", () => {
    const base = { baseUrl: "http://x", model: "m", apiKey: "k", apiKeyProblem: null, timeoutMs: 1000 };
    expect(createProvider({ ...base, provider: "OPENAI" }).kind).toBe("OPENAI");
    expect(createProvider({ ...base, provider: "ANTHROPIC" }).kind).toBe("ANTHROPIC");
    expect(createProvider({ ...base, provider: "MISTRAL" }).kind).toBe("MISTRAL");
  });
});

describe("isAiUsable (#221)", () => {
  const usable = async (settings: Record<string, unknown>) => {
    saved.settings = { ...nothingSaved, ...settings };
    return isAiUsable();
  };

  it("needs a provider with its model", async () => {
    expect(await usable({})).toBe(false);
    expect(await usable({ provider: "ANTHROPIC" })).toBe(false);
    expect(await usable({ provider: "OPENAI", baseUrl: "http://llm.lan/v1" })).toBe(false);
    // An OpenAI-compatible server on the network may need no key.
    expect(await usable({ provider: "OPENAI", baseUrl: "http://llm.lan/v1", model: "gpt-x" })).toBe(true);
  });

  it("needs a readable key for the hosted providers that always need one", async () => {
    expect(await usable({ provider: "ANTHROPIC", apiKeyEnc: keyOf("sk-saved") })).toBe(true);
    expect(await usable({ provider: "MISTRAL", apiKeyEnc: keyOf("sk", "b".repeat(32)) })).toBe(false);
    expect(needsApiKey("MISTRAL", "http://192.168.1.20:8080/v1")).toBe(true);
  });
});

describe("aiReadiness: the one answer to \"is AI ready?\"", () => {
  const readiness = async (settings: Record<string, unknown>) => {
    saved.settings = { ...nothingSaved, ...settings };
    return aiReadiness();
  };
  const refused = (over: Record<string, unknown> = {}) => ({ at: "2026-11-17T10:00:00.000Z", provider: "ANTHROPIC", baseUrl: "https://api.anthropic.com", model: "claude-sonnet-5-5", ok: false, seconds: null, error: "no", kind: "auth", ...over });

  it("says what's missing, in the order it's fixed in", async () => {
    expect(await readiness({})).toMatchObject({ state: "no-provider", message: expect.stringContaining("Add your AI key") });
    expect(await readiness({ provider: "OPENAI" })).toMatchObject({ state: "no-model", message: expect.stringContaining("Pick a model") });
    expect(await readiness({ provider: "ANTHROPIC" })).toMatchObject({ state: "no-key", message: expect.stringContaining("Anthropic API key") });
    expect(await readiness({ provider: "ANTHROPIC", apiKeyEnc: keyOf("sk", "b".repeat(32)) })).toMatchObject({ state: "key-unreadable", message: expect.stringContaining("DOSSIER_SECRET") });
    expect(await readiness({ provider: "ANTHROPIC", apiKeyEnc: keyOf("sk-saved") })).toEqual({ state: "ready" });
  });

  it("asks for a key where the status overview does: a hosted OpenAI-compatible server, not one on the network", async () => {
    expect(await readiness({ provider: "OPENAI", model: "gpt-x" })).toMatchObject({ state: "no-key" });
    expect(await readiness({ provider: "OPENAI", baseUrl: "https://openrouter.ai/api/v1", model: "gpt-x" })).toMatchObject({ state: "no-key" });
    expect(await readiness({ provider: "OPENAI", baseUrl: "http://192.168.1.20:8080/v1", model: "gpt-x" })).toEqual({ state: "ready" });
  });

  it("counts a key the provider refused as not ready, until a new key or a new test says otherwise", async () => {
    const key = keyOf("sk-saved");
    expect(await readiness({ provider: "ANTHROPIC", apiKeyEnc: key, aiTest: refused() })).toMatchObject({ state: "key-rejected" });
    // A test of something else, or one that failed for another reason, doesn't say the key is wrong.
    expect(await readiness({ provider: "ANTHROPIC", apiKeyEnc: key, aiTest: refused({ model: "other" }) })).toEqual({ state: "ready" });
    expect(await readiness({ provider: "ANTHROPIC", apiKeyEnc: key, aiTest: refused({ kind: "unreachable" }) })).toEqual({ state: "ready" });
    expect(await readiness({ provider: "ANTHROPIC", apiKeyEnc: key, aiTest: refused({ kind: "quota" }) })).toEqual({ state: "ready" });
    expect(await readiness({ provider: "ANTHROPIC", apiKeyEnc: key, aiTest: refused({ ok: true, kind: null }) })).toEqual({ state: "ready" });
  });
});

describe("sameServer", () => {
  it("compares scheme, host and port, with the provider's default for an empty address", () => {
    expect(sameServer("OPENAI", "https://openrouter.ai/v1", "https://OpenRouter.ai/api/v1/")).toBe(true);
    expect(sameServer("OPENAI", "", "https://api.openai.com/v1")).toBe(true);
    expect(sameServer("OPENAI", "https://openrouter.ai/api/v1", "https://openrouter.ai.example/api/v1")).toBe(false);
    expect(sameServer("OPENAI", "https://openrouter.ai", "http://openrouter.ai")).toBe(false);
    expect(sameServer("OPENAI", "http://localhost:1234", "http://host.docker.internal:1234")).toBe(false);
    expect(sameServer("OPENAI", "https://", "https://")).toBe(false);
  });
});
