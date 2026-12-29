import { EncryptJWT } from "jose";
import { describe, expect, it, vi } from "vitest";

import { deriveKey } from "@/lib/keys";

import { accountFingerprint, decodeSession, encodeSession, SESSION_LIFETIME } from "./session";

// encodeSession() takes the fingerprint's key from the environment.
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));

const secret = "a".repeat(32);
const key = deriveKey("session", secret);
const otherKey = deriveKey("session", "b".repeat(32));
const fingerprintKey = deriveKey("password-fingerprint", secret);
const account = { id: "user-1", passwordHash: "hash-of-a-password", twoStep: null };
const now = new Date("2026-09-27T12:00:00Z");
const later = (seconds: number) => new Date(now.getTime() + seconds * 1000);

describe("session tokens", () => {
  it("round-trips a browser session that lasts 24 hours", async () => {
    const token = await encodeSession(account, { persistent: false }, { key, now });
    expect(await decodeSession(token, { key, now })).toEqual({
      userId: "user-1",
      persistent: false,
      fingerprint: accountFingerprint(account),
      issuedAt: now,
      expiresAt: later(24 * 60 * 60),
    });
    expect(await decodeSession(token, { key, now: later(SESSION_LIFETIME.browser - 1) })).not.toBeNull();
    expect(await decodeSession(token, { key, now: later(SESSION_LIFETIME.browser) })).toBeNull();
  });

  it("keeps a persistent session for 30 days", async () => {
    const token = await encodeSession(account, { persistent: true }, { key, now });
    expect(await decodeSession(token, { key, now: later(29 * 24 * 60 * 60) })).toMatchObject({ persistent: true });
    expect(await decodeSession(token, { key, now: later(30 * 24 * 60 * 60) })).toBeNull();
  });

  it("is encrypted, not just signed", async () => {
    const token = await encodeSession(account, { persistent: true }, { key, now });
    expect(token.split(".")).toHaveLength(5); // JWE compact serialization
    expect(token).not.toContain(Buffer.from('"persistent"').toString("base64url"));
    expect(token).not.toContain(Buffer.from("user-1").toString("base64url"));
  });

  it("rejects tampered tokens, other keys and missing cookies", async () => {
    const token = await encodeSession(account, { persistent: false }, { key, now });
    const parts = token.split(".");
    const flipped = parts[3].startsWith("A") ? `B${parts[3].slice(1)}` : `A${parts[3].slice(1)}`;
    const tampered = [...parts.slice(0, 3), flipped, parts[4]].join(".");

    expect(await decodeSession(tampered, { key, now })).toBeNull();
    expect(await decodeSession(token, { key: otherKey, now })).toBeNull();
    expect(await decodeSession("not-a-token", { key, now })).toBeNull();
    expect(await decodeSession(undefined, { key, now })).toBeNull();
  });

  it("rejects well-formed tokens without the session's claims", async () => {
    const claims = { uid: "user-1", persistent: false, pwd: "fingerprint" };
    const made = (payload: Record<string, unknown>) =>
      new EncryptJWT(payload)
        .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
        .setIssuedAt(Math.floor(now.getTime() / 1000))
        .setExpirationTime("1h")
        .encrypt(key);
    expect(await decodeSession(await made(claims), { key, now })).not.toBeNull();
    for (const claim of ["uid", "persistent", "pwd"]) {
      expect(await decodeSession(await made({ ...claims, [claim]: undefined }), { key, now }), claim).toBeNull();
    }

    const noExpiry = await new EncryptJWT(claims).setProtectedHeader({ alg: "dir", enc: "A256GCM" }).setIssuedAt().encrypt(key);
    expect(await decodeSession(noExpiry, { key, now })).toBeNull();
  });
});

describe("derived keys", () => {
  it("gives each purpose its own key", () => {
    const secret = "c".repeat(32);
    expect(deriveKey("session", secret)).toHaveLength(32);
    expect(deriveKey("session", secret)).toEqual(deriveKey("session", secret));
    expect(deriveKey("session", secret)).not.toEqual(deriveKey("password-fingerprint", secret));
  });
});

describe("account fingerprint", () => {
  const fingerprint = accountFingerprint(account, fingerprintKey);

  it("changes with the password, and with two-step sign-in going on or off", () => {
    expect(accountFingerprint({ ...account, passwordHash: "another-hash" }, fingerprintKey)).not.toBe(fingerprint);
    const on = accountFingerprint({ ...account, twoStep: { since: "2026-09-27T12:00:00.000Z" } }, fingerprintKey);
    expect(on).not.toBe(fingerprint);
    // Using a code or a recovery code changes what's saved, but not since when it's on.
    expect(accountFingerprint({ ...account, twoStep: { since: "2026-09-27T12:00:00.000Z", lastStep: 7 } }, fingerprintKey)).toBe(on);
  });

  it("is short, stable and doesn't reveal the hash", () => {
    expect(fingerprint).toHaveLength(16);
    expect(accountFingerprint(account, fingerprintKey)).toBe(fingerprint);
    expect(fingerprint).not.toContain("hash");
    // Keyed with the secret: the same password under another secret gives another fingerprint.
    expect(accountFingerprint(account, deriveKey("password-fingerprint", "b".repeat(32)))).not.toBe(fingerprint);
  });
});
