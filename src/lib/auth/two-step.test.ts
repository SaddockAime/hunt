import { beforeEach, describe, expect, it, vi } from "vitest";

import { newTotpKey, stepAt, totpCode } from "./totp";
import { readTwoStep, replaceRecoveryCodes, secondStepPasses, turnOffTwoStep, turnOnTwoStep, twoStepView } from "./two-step";

// hunt: two-step sign-in as it's kept on the account.

const db = vi.hoisted(() => ({ user: { update: vi.fn(), updateMany: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "a".repeat(32) } }));

const KEY = newTotpKey();
const NOW = Date.parse("2026-12-01T10:00:00Z");
const LATER = NOW + 120_000;
const code = (at: number) => totpCode(KEY, stepAt(at));

/** The account's stored value, kept the way the database would: a change applies only over what was read. */
let stored: unknown;
const account = () => ({ id: "user-1", twoStep: stored });

beforeEach(() => {
  vi.clearAllMocks();
  stored = null;
  db.user.update.mockImplementation(async ({ data }) => void (stored = data.twoStep));
  db.user.updateMany.mockImplementation(async ({ where, data }) => {
    if (JSON.stringify(where.twoStep.equals) !== JSON.stringify(stored)) return { count: 0 };
    stored = data.twoStep;
    return { count: 1 };
  });
});

const turnOn = async () => (await turnOnTwoStep("user-1", KEY, code(NOW), NOW))!;

describe("turnOnTwoStep", () => {
  it("needs a right code, and keeps neither the key nor the recovery codes readable", async () => {
    expect(await turnOnTwoStep("user-1", KEY, "not it", NOW)).toBeNull();
    expect(db.user.update).not.toHaveBeenCalled();

    const codes = await turnOn();
    expect(codes).toHaveLength(10);
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "user-1" }, data: { twoStep: expect.anything() } });
    expect(JSON.stringify(stored)).not.toContain(KEY);
    expect(JSON.stringify(stored)).not.toContain(codes[0]);
    expect(twoStepView(stored)).toEqual({ on: true, since: "2026-12-01T10:00:00.000Z", recoveryLeft: 10 });
  });
});

describe("secondStepPasses", () => {
  it("lets anything through while it's off", async () => {
    expect(await secondStepPasses(account(), "")).toBe(true);
  });

  it("takes the app's code once", async () => {
    await turnOn();
    const before = account();
    expect(await secondStepPasses(before, code(LATER), LATER)).toBe(true);
    expect(await secondStepPasses(account(), code(LATER), LATER)).toBe(false);
    // Nor for a second sign-in that read the account before the first one used it.
    expect(await secondStepPasses(before, code(LATER), LATER)).toBe(false);
  });

  it("takes each recovery code once", async () => {
    const [first, second] = await turnOn();
    expect(await secondStepPasses(account(), first.toUpperCase(), LATER)).toBe(true);
    expect(await secondStepPasses(account(), first, LATER)).toBe(false);
    expect(await secondStepPasses(account(), second, LATER)).toBe(true);
    expect(twoStepView(stored)).toMatchObject({ recoveryLeft: 8 });
  });

  it("lets nothing through, rather than everything, when what's stored is damaged", async () => {
    stored = { key: "v1.x.y" };
    expect(readTwoStep(stored)).toBe("unreadable");
    expect(await secondStepPasses(account(), "123456", NOW)).toBe(false);
    expect(twoStepView(stored)).toMatchObject({ on: true, recoveryLeft: 0 });
  });
});

describe("replaceRecoveryCodes and turnOffTwoStep", () => {
  it("replaces the old codes, and only while it's on", async () => {
    expect(await replaceRecoveryCodes(account())).toBeNull();
    const [old] = await turnOn();
    const [fresh] = (await replaceRecoveryCodes(account()))!;
    expect(await secondStepPasses(account(), old, LATER)).toBe(false);
    expect(await secondStepPasses(account(), fresh, LATER)).toBe(true);
  });

  it("turns it off for that account alone", async () => {
    await turnOffTwoStep("user-1");
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "user-1" }, data: { twoStep: expect.anything() } });
  });
});
