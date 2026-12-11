import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40), DOSSIER_DATA_DIR: "/tmp" } }));

import { stepAt, totpCode } from "./totp";
import { replaceRecoveryCodes, secondStepPasses, turnOffTwoStep, turnOnTwoStep, twoStepIsOn, twoStepView } from "./two-step-store";

const KEY = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const NOW = 1_800_000_000_000;
const codeAt = (time: number) => totpCode(KEY, stepAt(time));

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "hunt-two-step-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("two-step sign-in (hunt)", () => {
  it("is off until a code from the app turns it on, and lets anyone through while off", () => {
    expect(twoStepIsOn(dir)).toBe(false);
    expect(secondStepPasses("", { dir })).toBe(true);
    expect(turnOnTwoStep(KEY, "000000", { dir, now: NOW })).toBeNull();
    expect(twoStepIsOn(dir)).toBe(false);
  });

  it("turns on with the right code, keeping the key encrypted and the recovery codes as hashes only", () => {
    const codes = turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW })!;
    expect(codes).toHaveLength(10);
    expect(twoStepView(dir)).toEqual({ on: true, since: new Date(NOW).toISOString(), recoveryLeft: 10 });
    const file = path.join(dir, "two-step.json");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const saved = readFileSync(file, "utf8");
    expect(saved).not.toContain(KEY);
    for (const code of codes) expect(saved).not.toContain(code);
  });

  it("takes each authenticator code once, and not the one used to turn it on", () => {
    turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW });
    expect(secondStepPasses(codeAt(NOW), { dir, now: NOW })).toBe(false);
    const later = NOW + 30_000;
    expect(secondStepPasses("", { dir, now: later })).toBe(false);
    expect(secondStepPasses("123", { dir, now: later })).toBe(false);
    expect(secondStepPasses(codeAt(later), { dir, now: later })).toBe(true);
    expect(secondStepPasses(codeAt(later), { dir, now: later })).toBe(false);
  });

  it("takes each recovery code once, in any case and spacing", () => {
    const [first, second] = turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW })!;
    expect(secondStepPasses(first.toUpperCase().replace("-", " "), { dir, now: NOW })).toBe(true);
    expect(secondStepPasses(first, { dir, now: NOW })).toBe(false);
    expect(twoStepView(dir)).toMatchObject({ recoveryLeft: 9 });
    expect(secondStepPasses(second, { dir, now: NOW })).toBe(true);
  });

  it("replaces the recovery codes, the old ones no longer working", () => {
    const [old] = turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW })!;
    const fresh = replaceRecoveryCodes(dir)!;
    expect(fresh).toHaveLength(10);
    expect(secondStepPasses(old, { dir, now: NOW })).toBe(false);
    expect(secondStepPasses(fresh[0], { dir, now: NOW })).toBe(true);
  });

  it("turns off, and has no codes to replace then", () => {
    turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW });
    turnOffTwoStep(dir);
    expect(twoStepIsOn(dir)).toBe(false);
    expect(replaceRecoveryCodes(dir)).toBeNull();
  });
});
