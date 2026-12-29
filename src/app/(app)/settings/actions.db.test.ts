import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { decryptApiKey } from "@/lib/ai/api-key";
import { AiError } from "@/lib/ai/errors";
import { MockProvider } from "@/lib/ai/providers/mock";
import { loadSettings } from "@/lib/settings-data";
import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../../../prisma/seed/built-ins";

import { json, stubFetch } from "@/lib/ai/test-http";
import { hashPassword } from "@/lib/auth/password-hash";
import { runAsEveryone } from "@/lib/current-user";
import { decryptSecret, JOB_SOURCE_KEY } from "@/lib/secrets";
import { clearJobSearchCache } from "@/lib/job-search/cache";
import { jsearchV2LastPage } from "@/test/job-search-fixtures";

import {
  savePortalField,
  savePortalKey,
  setPortalOn,
  testPortal,
  addDocumentLanguage,
  deleteMyAccount,
  listAiModels,
  saveAiProvider,
  saveAiTimeout,
  saveApiKey,
  testAiConnection,
  updateSettings,
} from "./actions";

// The actions run against the test database, signed in.
const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
const account = vi.hoisted(() => ({ admin: true }));
const endSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/session")>()),
  getSession: async () => ({ userId: "owner", email: "owner@example.org", admin: account.admin, persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
  endSession,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32), DOSSIER_DATA_DIR: "/tmp/hunt-settings-actions-test" } }));
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));
// The real config and key handling, with a mock model behind them.
const provider = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("@/lib/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai")>()),
  createProvider: vi.fn(() => provider.current),
}));

const refused = () => {
  throw AiError.of("auth");
};
const prisma = () => db.client!;
const settings = () => loadSettings();

beforeEach(async () => {
  await resetDatabase(prisma());
  // Everyone's, as the install's seed makes them, not the signed-in user's.
  await runAsEveryone(() => seedBuiltIns(prisma()));
  provider.current = new MockProvider({ model: "qwen2.5:3b", models: ["qwen2.5:3b", "llama3.1:8b"] });
  account.admin = true;
});
afterAll(() => prisma().$disconnect());

describe("saveAiProvider", () => {
  it("saves the provider, address and model (SET-1)", async () => {
    expect(await saveAiProvider({ provider: "OPENAI", baseUrl: " http://ollama:11434 ", model: "qwen2.5:3b" })).toEqual({
      ok: true,
      data: { keyState: "none", keyEnding: null },
    });
    expect(await settings()).toMatchObject({ provider: "OPENAI", baseUrl: "http://ollama:11434", model: "qwen2.5:3b" });
  });

  it("removes the key when the provider changes, so it never reaches another server, but only once that's agreed to", async () => {
    await saveAiProvider({ provider: "ANTHROPIC", baseUrl: "https://api.anthropic.com", model: "claude-sonnet-5" });
    await saveApiKey({ provider: "ANTHROPIC", change: { action: "set", value: "sk-ant-secret" } });
    await saveAiProvider({ provider: "ANTHROPIC", baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5" });
    expect((await settings()).apiKeyEnc).not.toBeNull();
    // Without the say-so, nothing is saved at all: not the provider, not the key's removal.
    expect(await saveAiProvider({ provider: "OPENAI", baseUrl: "https://llm.example/v1", model: "" })).toEqual({
      ok: true,
      data: { confirmKeyRemoval: true, keyState: "set", keyEnding: "cret" },
    });
    expect(await settings()).toMatchObject({ provider: "ANTHROPIC", model: "claude-opus-5-5" });
    expect((await settings()).apiKeyEnc).not.toBeNull();

    expect(await saveAiProvider({ provider: "OPENAI", baseUrl: "https://llm.example/v1", model: "", removeKey: true })).toMatchObject({ data: { keyState: "none", keyRemoved: true } });
    expect(await settings()).toMatchObject({ provider: "OPENAI", model: null, apiKeyEnc: null });
  });

  it("keeps the key for another path or model on its server, and asks before another host removes it (public PR 107)", async () => {
    await saveAiProvider({ provider: "OPENAI", baseUrl: "https://openrouter.ai/v1", model: "" });
    await saveApiKey({ provider: "OPENAI", change: { action: "set", value: "sk-or-secret" } });
    expect(await saveAiProvider({ provider: "OPENAI", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-6.1-terra" })).toEqual({
      ok: true,
      data: { keyState: "set", keyEnding: "cret" },
    });
    expect(decryptApiKey("owner", (await settings()).apiKeyEnc!)).toBe("sk-or-secret");

    expect(await saveAiProvider({ provider: "OPENAI", baseUrl: "https://api.deepseek.com", model: "" })).toMatchObject({ data: { confirmKeyRemoval: true } });
    expect(decryptApiKey("owner", (await settings()).apiKeyEnc!)).toBe("sk-or-secret");
    expect(await saveAiProvider({ provider: "OPENAI", baseUrl: "https://api.deepseek.com", model: "", removeKey: true })).toEqual({
      ok: true,
      data: { keyState: "none", keyEnding: null, keyRemoved: true },
    });
    expect((await settings()).apiKeyEnc).toBeNull();
    // Back on the first server, it stays gone, and there's nothing left to ask about.
    expect(await saveAiProvider({ provider: "OPENAI", baseUrl: "https://openrouter.ai/api/v1", model: "" })).toEqual({ ok: true, data: { keyState: "none", keyEnding: null } });
  });

  it("tells the layout to read the AI state again, so the overview doesn't show the old one", async () => {
    revalidatePath.mockClear();
    await saveAiProvider({ provider: "OPENAI", baseUrl: "http://ollama:11434", model: "qwen2.5:3b" });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });
});

describe("saveAiTimeout (public issue 118)", () => {
  it("saves whole seconds within the limits, and empty goes back to the default", async () => {
    expect(await saveAiTimeout({ seconds: 900 })).toEqual({ ok: true, data: { seconds: 900 } });
    expect((await loadSettings()).aiTimeoutSeconds).toBe(900);
    expect((await saveAiTimeout({ seconds: 4 })).ok).toBe(false);
    expect((await saveAiTimeout({ seconds: 3_601 })).ok).toBe(false);
    expect((await saveAiTimeout({ seconds: 12.5 })).ok).toBe(false);
    expect((await loadSettings()).aiTimeoutSeconds).toBe(900);
    await saveAiTimeout({ seconds: null });
    expect((await loadSettings()).aiTimeoutSeconds).toBeNull();
  });
});

describe("saveApiKey", () => {
  it("stores the key encrypted and says only that it's set, with its last four characters (ST4)", async () => {
    await saveAiProvider({ provider: "ANTHROPIC", baseUrl: "", model: "claude-sonnet-5" });
    const result = await saveApiKey({ provider: "ANTHROPIC", change: { action: "set", value: " sk-ant-secret-3f9a " } });
    expect(result).toEqual({ ok: true, data: { keyState: "set", keyEnding: "3f9a", check: { ok: true, model: "qwen2.5:3b", seconds: expect.any(Number), at: expect.any(String) } } });
    expect(JSON.stringify(result)).not.toContain("sk-ant");
    const { apiKeyEnc } = await settings();
    expect(apiKeyEnc).toMatch(/^v1\./);
    expect(decryptApiKey("owner", apiKeyEnc!)).toBe("sk-ant-secret-3f9a");
  });

  it("sends one short request with the new key and keeps what it found, with the kind of failure", async () => {
    await saveAiProvider({ provider: "ANTHROPIC", baseUrl: "", model: "claude-sonnet-5" });
    provider.current = new MockProvider({ model: "claude-sonnet-5", reply: refused });
    const result = await saveApiKey({ provider: "ANTHROPIC", change: { action: "set", value: "sk-ant-typo" } });
    expect(result).toMatchObject({ ok: true, data: { keyState: "set", check: { ok: false, kind: "auth", message: expect.stringContaining("didn't accept the API key") } } });
    // Kept, so a typo can be fixed; but the provider said no, so it isn't ready.
    expect((await settings()).apiKeyEnc).not.toBeNull();
    expect((await settings()).aiTest).toMatchObject({ ok: false, kind: "auth" });
  });

  it("forgets the old key's test, and asks nothing of the provider, while there's no model", async () => {
    await saveAiProvider({ provider: "OPENAI", baseUrl: "https://llm.example/v1", model: "some-model" });
    provider.current = new MockProvider({ model: "some-model", reply: refused });
    await saveApiKey({ provider: "OPENAI", change: { action: "set", value: "sk-typo" } });
    expect((await settings()).aiTest).toMatchObject({ ok: false, kind: "auth" });
    // Same server, so the key stays; the model is cleared.
    await saveAiProvider({ provider: "OPENAI", baseUrl: "https://llm.example/v1", model: "" });
    const asked = vi.fn();
    provider.current = { test: asked };
    expect(await saveApiKey({ provider: "OPENAI", change: { action: "set", value: "sk-right" } })).toMatchObject({ data: { check: null } });
    expect(asked).not.toHaveBeenCalled();
    expect((await settings()).aiTest).toBeNull();
  });

  it("saves the provider too when none was chosen yet", async () => {
    await saveApiKey({ provider: "ANTHROPIC", change: { action: "set", value: "sk-ant" } });
    expect(await settings()).toMatchObject({ provider: "ANTHROPIC" });
  });

  it("removes the key only when asked", async () => {
    await saveAiProvider({ provider: "ANTHROPIC", baseUrl: "", model: "" });
    await saveApiKey({ provider: "ANTHROPIC", change: { action: "set", value: "sk-ant" } });
    expect(await saveApiKey({ provider: "ANTHROPIC", change: { action: "clear" } })).toMatchObject({ data: { keyState: "none" } });
    expect((await settings()).apiKeyEnc).toBeNull();
  });

  it("refuses an empty key", async () => {
    expect(await saveApiKey({ provider: "ANTHROPIC", change: { action: "set", value: "  " } })).toMatchObject({ ok: false });
  });
});

describe("testAiConnection and listAiModels", () => {
  it("time a short prompt to the saved provider and list its models (SET-2)", async () => {
    expect(await testAiConnection({})).toEqual({ ok: true, data: { connected: true, model: "qwen2.5:3b", seconds: expect.any(Number), at: expect.any(String) } });
    expect(await listAiModels({})).toEqual({ ok: true, data: { models: ["qwen2.5:3b", "llama3.1:8b"], problem: null } });
  });

  it("keep the result with what it tested (E34-1)", async () => {
    const { data } = (await testAiConnection({})) as { data: { at: string; seconds: number } };
    expect((await settings()).aiTest).toEqual({ at: data.at, provider: "OPENAI", baseUrl: "https://api.openai.com/v1", model: expect.any(String), ok: true, seconds: data.seconds, error: null, kind: null });
    provider.current = new MockProvider({ model: null });
    await testAiConnection({});
    expect((await settings()).aiTest).toMatchObject({ ok: false, seconds: null, error: "Choose a model in Settings → AI key first." });
  });

  it("report a failure in plain words", async () => {
    provider.current = new MockProvider({ model: null });
    expect(await testAiConnection({})).toEqual({
      ok: true,
      data: { connected: false, message: "Choose a model in Settings → AI key first.", kind: "config", at: expect.any(String) },
    });
  });
});

describe("updateSettings (E10-2, E10-3)", () => {
  it("saves only the settings given", async () => {
    expect(await updateSettings({ creativity: "EXPRESSIVE", strict: false })).toEqual({ ok: true, data: null });
    expect(await settings()).toMatchObject({ creativity: "EXPRESSIVE", strict: false, showDiff: true, paper: "A4" });
  });

  it("goes back to the posting's language with null", async () => {
    await updateSettings({ docLanguage: "Dutch" });
    expect((await settings()).docLanguage).toBe("Dutch");
    await updateSettings({ docLanguage: null });
    expect((await settings()).docLanguage).toBeNull();
  });

  it("refuses settings it doesn't manage, like the API key", async () => {
    expect(await updateSettings({ apiKeyEnc: "x" } as never)).toMatchObject({ ok: false });
    expect(await updateSettings({ paper: "B5" as never })).toMatchObject({ ok: false });
  });
});

describe("addDocumentLanguage (E10-3)", () => {
  it("adds a new language to the list and writes in it", async () => {
    expect(await addDocumentLanguage({ name: " Hebrew " })).toEqual({ ok: true, data: { language: "Hebrew", added: true } });
    expect(await settings()).toMatchObject({ docLanguage: "Hebrew", customLanguages: ["Hebrew"] });
  });

  it("picks a language already in the list, in any case", async () => {
    expect(await addDocumentLanguage({ name: "dutch" })).toEqual({ ok: true, data: { language: "Dutch", added: false } });
    await addDocumentLanguage({ name: "Hebrew" });
    expect(await addDocumentLanguage({ name: "HEBREW" })).toEqual({ ok: true, data: { language: "Hebrew", added: false } });
    expect(await settings()).toMatchObject({ docLanguage: "Hebrew", customLanguages: ["Hebrew"] });
  });
});

describe("job search settings (E14-4, E22-3)", () => {
  const portal = (data: { portals: { id: string }[] }, id: string) => data.portals.find((entry) => entry.id === id)!;

  it("switches any number of portals on and off, and says what the section shows", async () => {
    const result = await setPortalOn({ portal: "JSEARCH", on: true });
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.data.portals.map((entry) => [entry.id, entry.on])).toEqual([
      ["JSEARCH", true],
      ["ADZUNA", false],
      ["FREEHIRE", false],
      ["RELIEFWEB", false],
      ["HIMALAYAS", false],
      ["WEWORKREMOTELY", false],
      ["MYJOBMAG", false],
      ["GREENHOUSE", false],
      ["LEVER", false],
      ["ASHBY", false],
      ["WORKABLE", false],
      ["RECRUITEE", false],
      ["TEAMTAILOR", false],
      ["BAMBOOHR", false],
    ]);
    await setPortalOn({ portal: "FREEHIRE", on: true });
    expect(Object.entries((await settings()).portals!).filter(([, entry]) => entry.on).map(([id]) => id)).toEqual(["JSEARCH", "FREEHIRE"]);
    await setPortalOn({ portal: "JSEARCH", on: false });
    expect((await settings()).portals!.JSEARCH.on).toBe(false);
    expect(await setPortalOn({ portal: "LINKEDIN" as never, on: true })).toMatchObject({ ok: false });
  });

  it("stores each portal's key encrypted, keeps it when switching, and only says it's set", async () => {
    await setPortalOn({ portal: "JSEARCH", on: true });
    const result = await savePortalKey({ portal: "JSEARCH", field: "key", change: { action: "set", value: " ak_secret " } });
    expect(result.ok && portal(result.data, "JSEARCH")).toMatchObject({ fields: [expect.objectContaining({ name: "key", keyState: "set" }), expect.anything()] });
    expect(JSON.stringify(result)).not.toContain("ak_secret");
    const stored = (await settings()).portalKeysEnc.JSEARCH.key;
    expect(stored).not.toContain("ak_secret");
    expect(decryptSecret(JOB_SOURCE_KEY, stored)).toBe("ak_secret");

    await savePortalField({ portal: "ADZUNA", field: "appId", value: " app-1 " });
    await savePortalKey({ portal: "ADZUNA", field: "key", change: { action: "set", value: "adz" } });
    await setPortalOn({ portal: "JSEARCH", on: false });
    expect(await settings()).toMatchObject({ portals: { ADZUNA: { fields: { appId: "app-1" } } }, portalKeysEnc: { JSEARCH: { key: stored } } });

    await savePortalKey({ portal: "JSEARCH", field: "key", change: { action: "clear" } });
    expect((await settings()).portalKeysEnc.JSEARCH).toEqual({});
    await savePortalField({ portal: "ADZUNA", field: "appId", value: "" });
    expect((await settings()).portals!.ADZUNA.fields).toEqual({});
    expect(await savePortalKey({ portal: "ADZUNA", field: "appId", change: { action: "set", value: "x" } })).toMatchObject({ ok: false });
  });

  it("starts a company board portal with its own list of boards, and keeps a list the user saves, an emptied one too (hunt)", async () => {
    const boards = (value: string) => ({ fields: [expect.objectContaining({ name: "boards", value })] });
    const started = await savePortalField({ portal: "WORKABLE", field: "boards", value: "laterite\ninkomoko" });
    expect(started.ok && portal(started.data, "WORKABLE")).toMatchObject(boards("laterite\ninkomoko"));
    expect((await settings()).portals!.WORKABLE.fields.boards).toBe("laterite\ninkomoko");
    // Emptied, it stays empty rather than going back to the starting list.
    const emptied = await savePortalField({ portal: "WORKABLE", field: "boards", value: "" });
    expect(emptied.ok && portal(emptied.data, "WORKABLE")).toMatchObject(boards(""));
    expect((await settings()).portals!.WORKABLE.fields.boards).toBe("");
    // Lever starts with none, so emptying it saves nothing.
    await savePortalField({ portal: "LEVER", field: "boards", value: "palantir" });
    await savePortalField({ portal: "LEVER", field: "boards", value: "" });
    expect((await settings()).portals!.LEVER.fields).toEqual({});
  });

  it("saves where the JSearch key is from, as one of its options only", async () => {
    const result = await savePortalField({ portal: "JSEARCH", field: "host", value: "rapidapi" });
    expect(result.ok && portal(result.data, "JSEARCH")).toMatchObject({ fields: [expect.anything(), expect.objectContaining({ name: "host", value: "rapidapi" })] });
    expect((await settings()).portals!.JSEARCH.fields.host).toBe("rapidapi");
    expect(await savePortalField({ portal: "JSEARCH", field: "host", value: "elsewhere" })).toEqual({ ok: false, error: "Choose one of the options." });
  });

  it("tests a portal with its key", async () => {
    clearJobSearchCache();
    expect(await testPortal({ portal: "JSEARCH" })).toEqual({
      ok: true,
      data: { connected: false, message: "Add your JSearch key in Settings → Job sources first." },
    });

    await savePortalKey({ portal: "JSEARCH", field: "key", change: { action: "set", value: "ak_secret" } });
    const requests = stubFetch(() => json(jsearchV2LastPage));
    expect(await testPortal({ portal: "JSEARCH" })).toEqual({ ok: true, data: { connected: true, seconds: expect.any(Number) } });
    expect(requests[0].headers.get("x-api-key")).toBe("ak_secret");

    stubFetch(() => json({}, { status: 401 }));
    expect(await testPortal({ portal: "JSEARCH" })).toEqual({
      ok: true,
      data: { connected: false, message: "JSearch didn't accept your key. Check it in Settings → Job sources." },
    });
    vi.unstubAllGlobals();
  });
});

describe("what only an admin changes", () => {
  it("refuses the job sources and their keys to anyone else", async () => {
    account.admin = false;
    const refusal = { ok: false, error: "Only the person who runs this copy of hunt can change that." };
    expect(await setPortalOn({ portal: "JSEARCH", on: true })).toEqual(refusal);
    expect(await savePortalField({ portal: "ADZUNA", field: "appId", value: "app-1" })).toEqual(refusal);
    expect(await savePortalKey({ portal: "JSEARCH", field: "key", change: { action: "set", value: "ak_secret" } })).toEqual(refusal);
    expect(await testPortal({ portal: "JSEARCH" })).toEqual(refusal);
    expect(await prisma().installSetting.count()).toBe(0);
  });
});

describe("deleteMyAccount", () => {
  const password = "correct horse battery";
  const users = () => prisma().user.findMany({ orderBy: { id: "asc" }, select: { id: true } });
  beforeEach(async () => {
    await prisma().user.update({ where: { id: "owner" }, data: { passwordHash: await hashPassword(password) } });
  });

  it("needs the password", async () => {
    expect(await deleteMyAccount({ password: "wrong" })).toEqual({ ok: false, error: "That's not your password." });
    expect(await users()).toEqual([{ id: "owner" }]);
    expect(endSession).not.toHaveBeenCalled();
  });

  it("keeps the only admin while others have accounts", async () => {
    await prisma().user.create({ data: { id: "other", email: "other@example.org", passwordHash: "" } });
    expect(await deleteMyAccount({ password })).toMatchObject({ ok: false, error: expect.stringContaining("only admin") });
    expect(await users()).toEqual([{ id: "other" }, { id: "owner" }]);
  });

  it("removes the account and signs out", async () => {
    await expect(deleteMyAccount({ password })).rejects.toMatchObject({ digest: expect.stringContaining("/login") });
    expect(await users()).toEqual([]);
    expect(endSession).toHaveBeenCalled();
  });
});
