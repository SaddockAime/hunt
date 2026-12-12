import { beforeEach, describe, expect, it, vi } from "vitest";

// hunt: Settings → Sign-in's actions. Each asks for the password again and
// counts as a sign-in attempt, so an unlocked browser can't guess it, and
// turning two-step sign-in on or off gives this browser a new session.

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_PUBLIC_URL: "https://hunt.example" } }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/desktop", () => ({ isDesktopApp: vi.fn(() => false) }));
vi.mock("@/lib/settings-views", () => ({ requestOrigin: async () => "http://localhost:3000" }));
vi.mock("@/lib/auth/session", () => ({
  getSession: vi.fn(async () => ({ persistent: true, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) })),
  passwordMatches: vi.fn(async (candidate: string) => candidate === "correct horse"),
  startSession: vi.fn(),
}));
vi.mock("@/lib/auth/known-browser", () => ({ knownBrowser: vi.fn(async () => "b-1") }));
vi.mock("@/lib/auth/login-throttle", () => ({ startLoginAttempt: vi.fn() }));
vi.mock("@/lib/auth/two-step-store", () => ({
  twoStepIsOn: vi.fn(() => false),
  turnOnTwoStep: vi.fn(),
  turnOffTwoStep: vi.fn(),
  replaceRecoveryCodes: vi.fn(),
}));

import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { startSession } from "@/lib/auth/session";
import { replaceRecoveryCodes, turnOffTwoStep, turnOnTwoStep, twoStepIsOn } from "@/lib/auth/two-step-store";
import { isDesktopApp } from "@/lib/desktop";

import { confirmTwoStep, newRecoveryCodes, startTwoStep, stopTwoStep } from "./sign-in-actions";

const KEY = "JBSWY3DPEHPK3PXP";
const CODES = ["aaaa-bbbb", "cccc-dddd"];
const succeeded = vi.fn(async () => {});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: true, succeeded });
  vi.mocked(twoStepIsOn).mockReturnValue(false);
  vi.mocked(turnOnTwoStep).mockReturnValue(CODES);
  vi.mocked(replaceRecoveryCodes).mockReturnValue(CODES);
  vi.mocked(isDesktopApp).mockReturnValue(false);
});

describe("startTwoStep", () => {
  it("gives a new key and its link, named after the server, saving nothing", async () => {
    const result = await startTwoStep({});
    expect(result).toMatchObject({ ok: true, data: { key: expect.stringMatching(/^[A-Z2-7]{32}$/), url: expect.stringContaining("hunt.example") } });
    expect(turnOnTwoStep).not.toHaveBeenCalled();
  });

  it("isn't for the desktop app", async () => {
    vi.mocked(isDesktopApp).mockReturnValue(true);
    expect(await startTwoStep({})).toMatchObject({ ok: false });
    expect(await confirmTwoStep({ key: KEY, code: "123456", password: "correct horse" })).toMatchObject({ ok: false });
    expect(startLoginAttempt).not.toHaveBeenCalled();
  });
});

describe("confirmTwoStep", () => {
  it("turns it on with the password and a code, and gives this browser a new session", async () => {
    expect(await confirmTwoStep({ key: KEY, code: "123456", password: "correct horse" })).toEqual({ ok: true, data: { codes: CODES }, toast: expect.stringContaining("Other browsers were signed out") });
    expect(turnOnTwoStep).toHaveBeenCalledWith(KEY, "123456");
    expect(succeeded).toHaveBeenCalled();
    // As it was signed in: "Keep me signed in" stays.
    expect(startSession).toHaveBeenCalledWith({ persistent: true });
  });

  it("needs the password: a code alone, at an unlocked screen, turns nothing on", async () => {
    expect(await confirmTwoStep({ key: KEY, code: "123456", password: "hunter2" })).toEqual({ ok: false, error: "That's not your password." });
    expect(turnOnTwoStep).not.toHaveBeenCalled();
    expect(succeeded).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it("counts a wrong code as a failed attempt, and leaves the session alone", async () => {
    vi.mocked(turnOnTwoStep).mockReturnValue(null);
    expect(await confirmTwoStep({ key: KEY, code: "000000", password: "correct horse" })).toMatchObject({ ok: false, error: expect.stringContaining("That code didn't work.") });
    expect(succeeded).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it("won't replace the app while it's on", async () => {
    vi.mocked(twoStepIsOn).mockReturnValue(true);
    expect(await confirmTwoStep({ key: KEY, code: "123456", password: "correct horse" })).toMatchObject({ ok: false, error: expect.stringContaining("already on") });
    expect(startLoginAttempt).not.toHaveBeenCalled();
  });
});

describe.each([
  ["newRecoveryCodes", (password: string) => newRecoveryCodes({ password })],
  ["stopTwoStep", (password: string) => stopTwoStep({ password })],
  ["confirmTwoStep", (password: string) => confirmTwoStep({ key: KEY, code: "123456", password })],
])("%s and the sign-in limits", (_, run) => {
  it("counts every try as a sign-in attempt, from this address and browser", async () => {
    await run("hunter2");
    expect(startLoginAttempt).toHaveBeenCalledWith({}, { ip: "203.0.113.9", browser: "b-1", ipTrusted: false });
    expect(succeeded).not.toHaveBeenCalled();
  });

  it("is refused after too many wrong passwords, before the password is even checked", async () => {
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: false, waitMs: 29_500, limit: "client" });
    const result = await run("correct horse");
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/Too many|try again|wait/i) });
    expect(turnOnTwoStep).not.toHaveBeenCalled();
    expect(turnOffTwoStep).not.toHaveBeenCalled();
    expect(replaceRecoveryCodes).not.toHaveBeenCalled();
  });
});

describe("newRecoveryCodes and stopTwoStep", () => {
  it("makes new codes with the right password only", async () => {
    vi.mocked(twoStepIsOn).mockReturnValue(true);
    expect(await newRecoveryCodes({ password: "hunter2" })).toEqual({ ok: false, error: "That's not your password." });
    expect(await newRecoveryCodes({ password: "correct horse" })).toMatchObject({ ok: true, data: { codes: CODES } });
    expect(succeeded).toHaveBeenCalledTimes(1);
    vi.mocked(replaceRecoveryCodes).mockReturnValue(null);
    expect(await newRecoveryCodes({ password: "correct horse" })).toMatchObject({ ok: false, error: expect.stringContaining("is off") });
  });

  it("turns it off with the right password, keeping this browser signed in", async () => {
    vi.mocked(twoStepIsOn).mockReturnValue(true);
    expect(await stopTwoStep({ password: "hunter2" })).toEqual({ ok: false, error: "That's not your password." });
    expect(turnOffTwoStep).not.toHaveBeenCalled();
    expect(await stopTwoStep({ password: "correct horse" })).toMatchObject({ ok: true });
    expect(turnOffTwoStep).toHaveBeenCalled();
    expect(startSession).toHaveBeenCalledWith({ persistent: true });
  });
});
