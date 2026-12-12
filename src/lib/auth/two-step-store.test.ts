import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(40), DOSSIER_DATA_DIR: "/tmp" } }));

import { hashRecoveryCode, stepAt, totpCode } from "./totp";
import { replaceRecoveryCodes, secondStepPasses, turnOffTwoStep, turnOnTwoStep, twoStepIsOn, twoStepMarker, twoStepUnreadable, twoStepView } from "./two-step-store";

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

  it.each([
    ["cut short", '{"key":"abc","recov'],
    ["empty", ""],
    ["without its key", '{"recovery":[]}'],
  ])("never reads a damaged file (%s) as off: nobody gets in, with or without a code", (_, text) => {
    const [recovery] = turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW })!;
    writeFileSync(path.join(dir, "two-step.json"), text);
    expect(twoStepIsOn(dir)).toBe(true);
    expect(twoStepUnreadable(dir)).toBe(true);
    expect(secondStepPasses("", { dir, now: NOW })).toBe(false);
    expect(secondStepPasses(recovery, { dir, now: NOW })).toBe(false);
    expect(secondStepPasses(codeAt(NOW + 30_000), { dir, now: NOW + 30_000 })).toBe(false);
    expect(replaceRecoveryCodes(dir)).toBeNull();
    expect(twoStepView(dir)).toEqual({ on: true, since: "", recoveryLeft: 0 });
    // Turning it off (with the password, in Settings) or reset-password clears it.
    turnOffTwoStep(dir);
    expect(twoStepUnreadable(dir)).toBe(false);
    expect(twoStepIsOn(dir)).toBe(false);
  });

  it("is unreadable, not off, when the file is there but can't be opened", () => {
    mkdirSync(path.join(dir, "two-step.json"));
    expect(twoStepUnreadable(dir)).toBe(true);
    expect(secondStepPasses("", { dir })).toBe(false);
  });

  it("writes the file whole: beside it first, then moved into place, leaving nothing behind", () => {
    turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW });
    secondStepPasses(codeAt(NOW + 30_000), { dir, now: NOW + 30_000 });
    replaceRecoveryCodes(dir);
    expect(readdirSync(dir)).toEqual(["two-step.json"]);
    expect(statSync(path.join(dir, "two-step.json")).mode & 0o777).toBe(0o600);
    expect(twoStepUnreadable(dir)).toBe(false);
  });

  it("still takes recovery codes kept the old way, without a salt", () => {
    turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW });
    const file = path.join(dir, "two-step.json");
    const saved = JSON.parse(readFileSync(file, "utf8")) as { salt?: string; recovery: string[] };
    expect(saved.salt).toMatch(/^[0-9a-f]{32}$/);
    delete saved.salt;
    saved.recovery = [hashRecoveryCode("k7m2-q9xa")];
    writeFileSync(file, JSON.stringify(saved));
    expect(secondStepPasses("k7m2-q9xb", { dir, now: NOW })).toBe(false);
    expect(secondStepPasses("K7M2 Q9XA", { dir, now: NOW })).toBe(true);
    expect(secondStepPasses("k7m2-q9xa", { dir, now: NOW })).toBe(false);
  });

  it("marks sessions with when it was turned on: nothing while off, another mark each time", () => {
    expect(twoStepMarker(dir)).toBe("");
    turnOnTwoStep(KEY, codeAt(NOW), { dir, now: NOW });
    const first = twoStepMarker(dir);
    expect(first).not.toBe("");
    // Using a code doesn't change it: sessions stay.
    secondStepPasses(codeAt(NOW + 30_000), { dir, now: NOW + 30_000 });
    expect(twoStepMarker(dir)).toBe(first);
    turnOffTwoStep(dir);
    expect(twoStepMarker(dir)).toBe("");
    turnOnTwoStep(KEY, codeAt(NOW + 60_000), { dir, now: NOW + 60_000 });
    expect(twoStepMarker(dir)).not.toBe(first);
  });
});
