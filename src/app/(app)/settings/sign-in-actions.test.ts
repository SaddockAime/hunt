import { beforeEach, describe, expect, it, vi } from "vitest";

// hunt: Settings → Sign-in's actions. Each asks for the password again and
// counts as a sign-in attempt, so an unlocked browser can't guess it, and
// changing the password or turning two-step sign-in on or off gives this
// browser a new session.

const db = vi.hoisted(() => ({ user: { findUniqueOrThrow: vi.fn(), update: vi.fn() } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_PUBLIC_URL: "https://hunt.example" } }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/settings-views", () => ({ requestOrigin: async () => "http://localhost:3000" }));
vi.mock("@/lib/auth/session", () => ({
  getSession: vi.fn(async () => ({ userId: "owner", persistent: true })),
  startSession: vi.fn(),
}));
vi.mock("@/lib/auth/password-hash", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/password-hash")>()),
  verifyPassword: vi.fn(async (candidate: string) => candidate === "correct horse"),
  hashPassword: vi.fn(async (password: string) => `hash of ${password}`),
}));
vi.mock("@/lib/auth/known-browser", () => ({ knownBrowser: vi.fn(async () => "b-1"), rememberBrowser: vi.fn() }));
vi.mock("@/lib/auth/login-throttle", () => ({ startLoginAttempt: vi.fn() }));
vi.mock("@/lib/auth/two-step", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/two-step")>()),
  turnOnTwoStep: vi.fn(),
  turnOffTwoStep: vi.fn(),
  replaceRecoveryCodes: vi.fn(),
}));

import { rememberBrowser } from "@/lib/auth/known-browser";
import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { startSession } from "@/lib/auth/session";
import { replaceRecoveryCodes, turnOffTwoStep, turnOnTwoStep } from "@/lib/auth/two-step";

import { changePassword, confirmTwoStep, newRecoveryCodes, startTwoStep, stopTwoStep } from "./sign-in-actions";

const KEY = "JBSWY3DPEHPK3PXP";
const CODES = ["aaaa-bbbb", "cccc-dddd"];
const ON = { key: "v1.x.y", recovery: ["hash"], lastStep: 1, since: "2026-12-01T00:00:00.000Z", salt: "salt" };
const succeeded = vi.fn(async () => {});
const account = { id: "owner", email: "owner@example.org", passwordHash: "old hash", twoStep: null as unknown };

beforeEach(() => {
  vi.clearAllMocks();
  account.twoStep = null;
  db.user.findUniqueOrThrow.mockResolvedValue(account);
  vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: true, succeeded });
  vi.mocked(turnOnTwoStep).mockResolvedValue(CODES);
  vi.mocked(replaceRecoveryCodes).mockResolvedValue(CODES);
});

describe("startTwoStep", () => {
  it("gives a new key and its link, named after the server, saving nothing", async () => {
    const result = await startTwoStep({});
    expect(result).toMatchObject({ ok: true, data: { key: expect.stringMatching(/^[A-Z2-7]{32}$/), url: expect.stringContaining("hunt.example") } });
    expect(turnOnTwoStep).not.toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
  });
});

describe("confirmTwoStep", () => {
  it("turns it on with the password and a code, and gives this browser a new session", async () => {
    expect(await confirmTwoStep({ key: KEY, code: "123456", password: "correct horse" })).toEqual({ ok: true, data: { codes: CODES }, toast: expect.stringContaining("Other browsers were signed out") });
    expect(turnOnTwoStep).toHaveBeenCalledWith("owner", KEY, "123456");
    expect(succeeded).toHaveBeenCalled();
    // As it was signed in: "Keep me signed in" stays.
    expect(startSession).toHaveBeenCalledWith(account, { persistent: true });
  });

  it("needs the password: a code alone, at an unlocked screen, turns nothing on", async () => {
    expect(await confirmTwoStep({ key: KEY, code: "123456", password: "hunter2" })).toEqual({ ok: false, error: "That's not your password." });
    expect(turnOnTwoStep).not.toHaveBeenCalled();
    expect(succeeded).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it("counts a wrong code as a failed attempt, and leaves the session alone", async () => {
    vi.mocked(turnOnTwoStep).mockResolvedValue(null);
    expect(await confirmTwoStep({ key: KEY, code: "000000", password: "correct horse" })).toMatchObject({ ok: false, error: expect.stringContaining("That code didn't work.") });
    expect(succeeded).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it("won't replace the app while it's on", async () => {
    account.twoStep = ON;
    expect(await confirmTwoStep({ key: KEY, code: "123456", password: "correct horse" })).toMatchObject({ ok: false, error: expect.stringContaining("already on") });
    expect(turnOnTwoStep).not.toHaveBeenCalled();
  });
});

describe.each([
  ["newRecoveryCodes", (password: string) => newRecoveryCodes({ password })],
  ["stopTwoStep", (password: string) => stopTwoStep({ password })],
  ["confirmTwoStep", (password: string) => confirmTwoStep({ key: KEY, code: "123456", password })],
  ["changePassword", (password: string) => changePassword({ current: password, password: "a new long password", confirm: "a new long password" })],
])("%s and the sign-in limits", (_, run) => {
  it("counts every try as a sign-in attempt, from this address and browser", async () => {
    await run("hunter2");
    expect(startLoginAttempt).toHaveBeenCalledWith(db, { ip: "203.0.113.9", account: "owner@example.org", browser: "b-1", ipTrusted: false });
    expect(succeeded).not.toHaveBeenCalled();
  });

  it("is refused after too many wrong passwords, before the password is even checked", async () => {
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: false, waitMs: 29_500 });
    const result = await run("correct horse");
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/Too many|try again|wait/i) });
    expect(turnOnTwoStep).not.toHaveBeenCalled();
    expect(turnOffTwoStep).not.toHaveBeenCalled();
    expect(replaceRecoveryCodes).not.toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
  });
});

describe("newRecoveryCodes and stopTwoStep", () => {
  it("makes new codes with the right password only", async () => {
    expect(await newRecoveryCodes({ password: "hunter2" })).toEqual({ ok: false, error: "That's not your password." });
    expect(await newRecoveryCodes({ password: "correct horse" })).toMatchObject({ ok: true, data: { codes: CODES } });
    expect(succeeded).toHaveBeenCalledTimes(1);
    vi.mocked(replaceRecoveryCodes).mockResolvedValue(null);
    expect(await newRecoveryCodes({ password: "correct horse" })).toMatchObject({ ok: false, error: expect.stringContaining("is off") });
  });

  it("turns it off with the right password, keeping this browser signed in", async () => {
    expect(await stopTwoStep({ password: "hunter2" })).toEqual({ ok: false, error: "That's not your password." });
    expect(turnOffTwoStep).not.toHaveBeenCalled();
    expect(await stopTwoStep({ password: "correct horse" })).toMatchObject({ ok: true });
    expect(turnOffTwoStep).toHaveBeenCalledWith("owner");
    expect(startSession).toHaveBeenCalledWith(account, { persistent: true });
  });
});

describe("changePassword", () => {
  const change = (current: string, password: string, confirm = password) => changePassword({ current, password, confirm });

  it("saves the new one on the signed-in account, and gives this browser a new session", async () => {
    expect(await change("correct horse", "a new long password")).toMatchObject({ ok: true, toast: expect.stringContaining("Other browsers were signed out") });
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "owner" }, data: { passwordHash: "hash of a new long password" } });
    expect(succeeded).toHaveBeenCalled();
    expect(startSession).toHaveBeenCalledWith(account, { persistent: true });
    expect(rememberBrowser).toHaveBeenCalledWith(account);
  });

  it("needs the current one", async () => {
    expect(await change("hunter2", "a new long password")).toEqual({ ok: false, error: "That's not your password." });
    expect(db.user.update).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it("refuses a short or mistyped new one without using up a try", async () => {
    expect(await change("correct horse", "short")).toMatchObject({ ok: false, error: expect.stringContaining("characters") });
    expect(await change("correct horse", "a new long password", "a new long passwore")).toMatchObject({ ok: false, error: "The two passwords aren't the same." });
    expect(startLoginAttempt).not.toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
  });
});
