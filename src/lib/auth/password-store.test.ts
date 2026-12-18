import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const config: { DOSSIER_PASSWORD?: string; DOSSIER_DATA_DIR: string } = { DOSSIER_DATA_DIR: "/nowhere" };
vi.mock("@/lib/env", () => ({ env: config }));

const { forgetStoredPassword, passwordHash, passwordIsSet, replacePassword, savePassword } = await import("./password-store");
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

  it("saves the password once, as a hash", async () => {
    expect(await savePassword("kigali-jobs-2026", dir)).toBe(true);
    const hash = passwordHash(dir)!;
    expect(await verifyPassword("kigali-jobs-2026", hash)).toBe(true);
    expect(readFileSync(path.join(dir, "password-hash"), "utf8")).not.toContain("kigali");
    expect(statSync(path.join(dir, "password-hash")).mode & 0o777).toBe(0o600);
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

  it("replaces a forgotten password, at once and after a restart", async () => {
    await savePassword("kigali-jobs-2026", dir);
    await replacePassword("musanze-jobs-2027", dir);
    expect(await verifyPassword("musanze-jobs-2027", passwordHash(dir)!)).toBe(true);
    forgetStoredPassword();
    expect(await verifyPassword("musanze-jobs-2027", passwordHash(dir)!)).toBe(true);
    expect(await verifyPassword("kigali-jobs-2026", passwordHash(dir)!)).toBe(false);
  });
});
