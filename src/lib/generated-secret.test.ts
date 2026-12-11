import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SECRET_FILE, withGeneratedSecret } from "./generated-secret";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "hunt-secret-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("withGeneratedSecret (hunt)", () => {
  it("leaves a DOSSIER_SECRET that's set alone, and writes nothing", () => {
    const source = { DOSSIER_SECRET: "x".repeat(40), DOSSIER_DATA_DIR: dir };
    expect(withGeneratedSecret(source)).toBe(source);
    expect(() => statSync(path.join(dir, SECRET_FILE))).toThrow();
  });

  it("makes one once, long enough, readable by the server's user only, and says where", () => {
    const log = vi.fn();
    const first = withGeneratedSecret({ DOSSIER_DATA_DIR: dir, DOSSIER_SECRET: "" }, log);
    expect(first.DOSSIER_SECRET!.length).toBeGreaterThanOrEqual(32);
    expect(readFileSync(path.join(dir, SECRET_FILE), "utf8").trim()).toBe(first.DOSSIER_SECRET);
    expect(statSync(path.join(dir, SECRET_FILE)).mode & 0o777).toBe(0o600);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(path.join(dir, SECRET_FILE)));

    // The next start reads the same one, quietly.
    log.mockClear();
    expect(withGeneratedSecret({ DOSSIER_DATA_DIR: dir }, log).DOSSIER_SECRET).toBe(first.DOSSIER_SECRET);
    expect(log).not.toHaveBeenCalled();
  });

  it("uses the one already in the folder", () => {
    writeFileSync(path.join(dir, SECRET_FILE), "kept-from-before-".padEnd(40, "k") + "\n");
    expect(withGeneratedSecret({ DOSSIER_DATA_DIR: dir }).DOSSIER_SECRET).toBe("kept-from-before-".padEnd(40, "k"));
  });

  it("changes nothing when the folder can't be written, so the usual error says what to do", () => {
    const blocked = path.join(dir, "a-file");
    writeFileSync(blocked, "");
    const source = { DOSSIER_DATA_DIR: path.join(blocked, "data") };
    expect(withGeneratedSecret(source, () => {}).DOSSIER_SECRET).toBeUndefined();
  });
});
