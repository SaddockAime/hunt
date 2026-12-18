import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_DATA_DIR: "/nowhere" } }));

const { CODE_FILE, codeMatches, forgetCode, makeCode } = await import("./owner-code");

let dir: string;
const file = (purpose: "setup" | "reset") => path.join(dir, CODE_FILE[purpose]);
const codeInFile = (purpose: "setup" | "reset") => /^\s*([A-Z0-9]{4}-[A-Z0-9]{4})\s*$/m.exec(readFileSync(file(purpose), "utf8"))![1];

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "hunt-code-"));
});
afterEach(() => {
  forgetCode("setup", dir);
  forgetCode("reset", dir);
  rmSync(dir, { recursive: true, force: true });
});

describe("the owner's codes (hunt's first run and Forgot your password?)", () => {
  it("writes each code to its own file in the data folder, readable by its owner only, with words saying what it's for", () => {
    const setup = makeCode("setup", { dir });
    const reset = makeCode("reset", { dir });
    expect(setup).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(codeInFile("setup")).toBe(setup);
    expect(codeInFile("reset")).toBe(reset);
    expect(statSync(file("setup")).mode & 0o777).toBe(0o600);
    expect(readFileSync(file("setup"), "utf8")).toContain("Choose your password");
    expect(readFileSync(file("reset"), "utf8")).toContain("Forgot your password?");
  });

  it("matches in any case, with or without the dash, and nothing else", () => {
    const code = makeCode("reset", { dir });
    expect(codeMatches("reset", "", { dir })).toBe(false);
    expect(codeMatches("setup", code, { dir })).toBe(false);
    expect(codeMatches("reset", code.toLowerCase(), { dir })).toBe(true);
    expect(codeMatches("reset", ` ${code.replace("-", "")} `, { dir })).toBe(true);
  });

  it("keeps a code that's still good when asked again, so nobody can swap it", () => {
    for (const purpose of ["setup", "reset"] as const) {
      const first = makeCode(purpose, { dir });
      expect(makeCode(purpose, { dir })).toBe(first);
    }
  });

  it("stops a reset code after 15 minutes, but keeps a setup code until it's used", () => {
    const now = Date.now();
    const reset = makeCode("reset", { dir });
    const setup = makeCode("setup", { dir });
    const sixteenMinutesAgo = (now - 16 * 60_000) / 1000;
    utimesSync(file("reset"), sixteenMinutesAgo, sixteenMinutesAgo);
    utimesSync(file("setup"), sixteenMinutesAgo, sixteenMinutesAgo);
    expect(codeMatches("reset", reset, { dir, now })).toBe(false);
    expect(existsSync(file("reset"))).toBe(false);
    expect(codeMatches("setup", setup, { dir, now })).toBe(true);
  });

  it("throws a reset code away after five wrong tries, and replaces a setup code", () => {
    const reset = makeCode("reset", { dir });
    const setup = makeCode("setup", { dir });
    for (let i = 0; i < 4; i++) codeMatches("reset", "AAAA-AAAA", { dir });
    expect(existsSync(file("reset"))).toBe(true);
    codeMatches("reset", "AAAA-AAAA", { dir });
    expect(existsSync(file("reset"))).toBe(false);
    expect(codeMatches("reset", reset, { dir })).toBe(false);

    for (let i = 0; i < 5; i++) codeMatches("setup", "AAAA-AAAA", { dir });
    expect(codeMatches("setup", setup, { dir })).toBe(false);
    expect(codeMatches("setup", codeInFile("setup"), { dir })).toBe(true);
  });

  it("is gone once used, and matches nothing when there's none", () => {
    const code = makeCode("reset", { dir });
    forgetCode("reset", dir);
    expect(codeMatches("reset", code, { dir })).toBe(false);
    expect(codeMatches("setup", "AAAA-AAAA", { dir })).toBe(false);
  });
});
