import { describe, expect, it, vi } from "vitest";

import { encryptSecret, SINGLE_USER_API_KEY } from "@/lib/secrets";

import {
  API_KEY_UNREADABLE,
  ApiKeyUnreadable,
  apiKeyState,
  applyApiKeyChange,
  decryptApiKey,
  encryptApiKey,
} from "./api-key";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));

const KEY = "sk-ant-api03-example-key";
const USER = "user-1";

describe("API key encryption", () => {
  it("round-trips", () => {
    expect(decryptApiKey(USER, encryptApiKey(USER, KEY))).toBe(KEY);
  });

  it("uses a fresh IV every time and never stores the key in the clear", () => {
    const first = encryptApiKey(USER, KEY);
    const second = encryptApiKey(USER, KEY);
    expect(first).not.toBe(second);
    expect(first).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(first).not.toContain("example");
  });

  it("is one person's own: nobody else's account can read it", () => {
    const stored = encryptApiKey(USER, KEY);
    expect(() => decryptApiKey("user-2", stored)).toThrow(ApiKeyUnreadable);
    expect(() => decryptApiKey("owner", stored)).toThrow(ApiKeyUnreadable);
    expect(apiKeyState("user-2", stored)).toBe("unreadable");
  });

  it("reads a key saved before accounts, for the account that took over that copy's data alone", () => {
    const old = encryptSecret(SINGLE_USER_API_KEY, KEY);
    expect(decryptApiKey("owner", old)).toBe(KEY);
    expect(apiKeyState("owner", old)).toBe("set");
    expect(() => decryptApiKey(USER, old)).toThrow(ApiKeyUnreadable);
  });

  it("refuses a tampered value", () => {
    const [version, iv, data] = encryptApiKey(USER, KEY).split(".");
    const bytes = Buffer.from(data, "base64url");
    bytes[0] ^= 1;
    expect(() => decryptApiKey(USER, [version, iv, bytes.toString("base64url")].join("."))).toThrow(ApiKeyUnreadable);
  });

  it("refuses a value encrypted with another secret", () => {
    const stored = encryptApiKey(USER, KEY, "b".repeat(32));
    expect(() => decryptApiKey(USER, stored)).toThrow(API_KEY_UNREADABLE);
  });

  it("refuses unknown versions and malformed values", () => {
    const [, iv, data] = encryptApiKey(USER, KEY).split(".");
    for (const stored of [`v2.${iv}.${data}`, "garbage", "v1..", `v1.${iv}.${data}.extra`]) {
      expect(() => decryptApiKey(USER, stored), stored).toThrow(ApiKeyUnreadable);
    }
  });

  it("never puts key material in its error", () => {
    let error: unknown;
    try {
      decryptApiKey(USER, encryptApiKey(USER, KEY, "b".repeat(32)));
    } catch (caught) {
      error = caught;
    }
    expect(String(error)).not.toContain(KEY);
    expect((error as Error).message).toBe(API_KEY_UNREADABLE);
  });
});

describe("apiKeyState", () => {
  it("tells whether a key is saved and readable, without revealing it", () => {
    expect(apiKeyState(USER, null)).toBe("none");
    expect(apiKeyState(USER, encryptApiKey(USER, KEY))).toBe("set");
    expect(apiKeyState(USER, encryptApiKey(USER, KEY, "b".repeat(32)))).toBe("unreadable");
  });
});

describe("applyApiKeyChange", () => {
  const stored = encryptApiKey(USER, KEY);

  it("keeps the saved key unless told otherwise", () => {
    expect(applyApiKeyChange(USER, stored, { action: "keep" })).toBe(stored);
    expect(applyApiKeyChange(USER, stored, { action: "set", value: "   " })).toBe(stored);
  });

  it("replaces it with a new, encrypted one", () => {
    const next = applyApiKeyChange(USER, stored, { action: "set", value: " sk-new " });
    expect(next).not.toBe(stored);
    expect(decryptApiKey(USER, next!)).toBe("sk-new");
  });

  it("removes it only when cleared", () => {
    expect(applyApiKeyChange(USER, stored, { action: "clear" })).toBeNull();
  });
});
