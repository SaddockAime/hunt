import { beforeEach, describe, expect, it, vi } from "vitest";

import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { replacePassword } from "@/lib/auth/password-store";
import { codeMatches, forgetCode, makeCode } from "@/lib/auth/owner-code";
import { startSession } from "@/lib/auth/session";
import { turnOffTwoStep } from "@/lib/auth/two-step-store";
import { isDesktopApp } from "@/lib/desktop";

import { askForResetCode, resetPassword } from "./actions";

const config = vi.hoisted(() => ({ DOSSIER_PASSWORD: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env: config }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(), startSession: vi.fn() }));
vi.mock("@/lib/auth/login-throttle", () => ({ startLoginAttempt: vi.fn() }));
vi.mock("@/lib/auth/known-browser", () => ({ knownBrowser: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/desktop", () => ({ isDesktopApp: vi.fn(() => false) }));
vi.mock("@/lib/auth/password-store", () => ({ MIN_PASSWORD_LENGTH: 8, replacePassword: vi.fn() }));
vi.mock("@/lib/auth/two-step-store", () => ({ turnOffTwoStep: vi.fn() }));
vi.mock("@/lib/auth/owner-code", () => ({
  RESET_CODE_MINUTES: 15,
  makeCode: vi.fn(),
  codeMatches: vi.fn((purpose: string, code: string) => purpose === "reset" && code === "ABCD-EFGH"),
  forgetCode: vi.fn(),
}));

const succeeded = vi.fn();

describe("Forgot your password (hunt)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.DOSSIER_PASSWORD = undefined;
    vi.mocked(isDesktopApp).mockReturnValue(false);
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: true, succeeded });
  });

  it("makes a code on request", async () => {
    await expect(askForResetCode({})).resolves.toEqual({ ok: true, data: {} });
    expect(makeCode).toHaveBeenCalledWith("reset");
  });

  it("with the right code, saves the new password, turns two-step off, uses the code up and signs in", async () => {
    await expect(resetPassword({ code: "ABCD-EFGH", password: "new password", confirm: "new password" })).resolves.toEqual({
      ok: true,
      data: { redirectTo: "/" },
    });
    expect(replacePassword).toHaveBeenCalledWith("new password");
    expect(turnOffTwoStep).toHaveBeenCalled();
    expect(forgetCode).toHaveBeenCalledWith("reset");
    expect(succeeded).toHaveBeenCalled();
    expect(startSession).toHaveBeenCalledWith({ persistent: false });
  });

  it("refuses a wrong code, counted like a sign-in, and changes nothing", async () => {
    const result = await resetPassword({ code: "AAAA-AAAA", password: "new password", confirm: "new password" });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("code isn't right") });
    expect(startLoginAttempt).toHaveBeenCalled();
    expect(replacePassword).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it("checks the new password before trying the code, so a typo doesn't use up a try", async () => {
    await expect(resetPassword({ code: "ABCD-EFGH", password: "short", confirm: "short" })).resolves.toMatchObject({ ok: false });
    await expect(resetPassword({ code: "ABCD-EFGH", password: "new password", confirm: "other password" })).resolves.toMatchObject({ ok: false });
    expect(codeMatches).not.toHaveBeenCalled();
    expect(startLoginAttempt).not.toHaveBeenCalled();
  });

  it("stops when there have been too many tries", async () => {
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: false, limit: "client", waitMs: 60_000 });
    await expect(resetPassword({ code: "ABCD-EFGH", password: "new password", confirm: "new password" })).resolves.toMatchObject({ ok: false });
    expect(codeMatches).not.toHaveBeenCalled();
  });

  it("can't work while DOSSIER_PASSWORD sets the password, or in the desktop app", async () => {
    config.DOSSIER_PASSWORD = "scrypt:...";
    await expect(askForResetCode({})).resolves.toMatchObject({ ok: false, error: expect.stringContaining("DOSSIER_PASSWORD") });
    config.DOSSIER_PASSWORD = undefined;
    vi.mocked(isDesktopApp).mockReturnValue(true);
    await expect(resetPassword({ code: "ABCD-EFGH", password: "new password", confirm: "new password" })).resolves.toMatchObject({ ok: false });
    expect(makeCode).not.toHaveBeenCalled();
    expect(replacePassword).not.toHaveBeenCalled();
  });
});
