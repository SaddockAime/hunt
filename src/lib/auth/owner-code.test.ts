import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_DATA_DIR: "/nowhere" } }));

const { CODE_FILE, codeMatches, forgetCode, makeCode } = await import("./owner-code");

let dir: string;
const file = () => path.join(dir, CODE_FILE);
const codeInFile = () => /^\s*([A-Z0-9]{4}-[A-Z0-9]{4})\s*$/m.exec(readFileSync(file(), "utf8"))![1];

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "hunt-code-"));
});
afterEach(() => {
  forgetCode(dir);
  rmSync(dir, { recursive: true, force: true });
});

describe("the setup code (hunt's first run)", () => {
  it("is written to a file in the data folder, readable by its owner only, with words saying what it's for", () => {
    const code = makeCode(dir);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(codeInFile()).toBe(code);
    expect(statSync(file()).mode & 0o777).toBe(0o600);
    expect(readFileSync(file(), "utf8")).toContain("Make the first account");
  });

  it("matches in any case, with or without the dash, and nothing else", () => {
    const code = makeCode(dir);
    expect(codeMatches("", dir)).toBe(false);
    expect(codeMatches(code.toLowerCase(), dir)).toBe(true);
    expect(codeMatches(` ${code.replace("-", "")} `, dir)).toBe(true);
  });

  it("keeps a code that's still good when asked again, so nobody can swap it", () => {
    const first = makeCode(dir);
    expect(makeCode(dir)).toBe(first);
  });

  it("is replaced after five wrong tries", () => {
    const code = makeCode(dir);
    for (let i = 0; i < 4; i++) codeMatches("AAAA-AAAA", dir);
    expect(codeInFile()).toBe(code);
    codeMatches("AAAA-AAAA", dir);
    expect(codeMatches(code, dir)).toBe(false);
    expect(codeMatches(codeInFile(), dir)).toBe(true);
  });

  it("is gone once used, and matches nothing when there's none", () => {
    const code = makeCode(dir);
    forgetCode(dir);
    expect(codeMatches(code, dir)).toBe(false);
    expect(codeMatches("AAAA-AAAA", dir)).toBe(false);
  });
});
