import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const config: { DOSSIER_PASSWORD?: string; DOSSIER_DATA_DIR: string } = { DOSSIER_DATA_DIR: "/nowhere" };
vi.mock("@/lib/env", () => ({ env: config }));

const { firstRunToken, firstRunTokenMatches, forgetStoredPassword, passwordHash, passwordIsSet, savePassword } = await import("./password-store");
const { verifyPassword } = await import("./password-hash");

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "hunt-password-"));
  delete config.DOSSIER_PASSWORD;
  forgetStoredPassword();
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the password store (hunt's first run)", () => {
  it("has no password until one is chosen", () => {
    expect(passwordIsSet(dir)).toBe(false);
    expect(passwordHash(dir)).toBeNull();
  });

  it("keeps the same token until the password is saved, readable by its owner only", () => {
    const token = firstRunToken(dir);
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(firstRunToken(dir)).toBe(token);
    expect(statSync(path.join(dir, "first-run-token")).mode & 0o777).toBe(0o600);
    expect(firstRunTokenMatches(token, dir)).toBe(true);
    expect(firstRunTokenMatches(`${token}x`, dir)).toBe(false);
    expect(firstRunTokenMatches("", dir)).toBe(false);
  });

  it("refuses every token while there's none", () => {
    expect(firstRunTokenMatches("anything", dir)).toBe(false);
  });

  it("saves the password once, as a hash, and removes the token", async () => {
    const token = firstRunToken(dir);
    expect(await savePassword("kigali-jobs-2026", dir)).toBe(true);
    const hash = passwordHash(dir)!;
    expect(await verifyPassword("kigali-jobs-2026", hash)).toBe(true);
    expect(readFileSync(path.join(dir, "password-hash"), "utf8")).not.toContain("kigali");
    expect(statSync(path.join(dir, "password-hash")).mode & 0o777).toBe(0o600);
    expect(firstRunTokenMatches(token, dir)).toBe(false);
    expect(await savePassword("another-password", dir)).toBe(false);
    expect(passwordHash(dir)).toBe(hash);
  });

  it("reads a saved password after a restart", async () => {
    await savePassword("kigali-jobs-2026", dir);
    forgetStoredPassword();
    expect(passwordIsSet(dir)).toBe(true);
  });

  it("lets DOSSIER_PASSWORD win while it's set", async () => {
    await savePassword("kigali-jobs-2026", dir);
    config.DOSSIER_PASSWORD = "argon2id:from-env";
    expect(passwordHash(dir)).toBe("argon2id:from-env");
  });
});
