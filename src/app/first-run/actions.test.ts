import { beforeEach, describe, expect, it, vi } from "vitest";

import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { codeMatches, forgetCode } from "@/lib/auth/owner-code";
import { passwordIsSet, savePassword } from "@/lib/auth/password-store";
import { startSession } from "@/lib/auth/session";

import { choosePassword } from "./actions";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(), startSession: vi.fn() }));
vi.mock("@/lib/auth/login-throttle", () => ({ startLoginAttempt: vi.fn() }));
vi.mock("@/lib/auth/known-browser", () => ({ knownBrowser: vi.fn(async () => null) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/password-store", () => ({ MIN_PASSWORD_LENGTH: 8, passwordIsSet: vi.fn(() => false), savePassword: vi.fn(async () => true) }));
vi.mock("@/lib/auth/owner-code", () => ({
  CODE_FILE: { setup: "setup-code.txt", reset: "reset-code.txt" },
  codeMatches: vi.fn((purpose: string, code: string) => purpose === "setup" && code === "ABCD-EFGH"),
  forgetCode: vi.fn(),
}));

const succeeded = vi.fn();
const choose = (code: string, password = "first password", confirm = password) => choosePassword({ code, password, confirm });

describe("choosing the first password (hunt)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(passwordIsSet).mockReturnValue(false);
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: true, succeeded });
  });

  it("with the setup code, saves the password, uses the code up, signs in and goes to the setup guide", async () => {
    await expect(choose("abcd-efgh")).resolves.toMatchObject({ ok: false });
    await expect(choose("ABCD-EFGH")).resolves.toEqual({ ok: true, data: { redirectTo: "/welcome" } });
    expect(savePassword).toHaveBeenCalledWith("first password");
    expect(forgetCode).toHaveBeenCalledWith("setup");
    expect(succeeded).toHaveBeenCalled();
    expect(startSession).toHaveBeenCalledWith({ persistent: true });
  });

  it("refuses a wrong code, counted like a sign-in, and saves nothing", async () => {
    const result = await choose("AAAA-AAAA");
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("setup-code.txt") });
    expect(startLoginAttempt).toHaveBeenCalled();
    expect(savePassword).not.toHaveBeenCalled();
  });

  it("checks the password before trying the code, so a typo doesn't use up a try", async () => {
    await expect(choose("ABCD-EFGH", "short")).resolves.toMatchObject({ ok: false });
    await expect(choose("ABCD-EFGH", "first password", "other password")).resolves.toMatchObject({ ok: false });
    expect(codeMatches).not.toHaveBeenCalled();
  });

  it("is refused once a password is set", async () => {
    vi.mocked(passwordIsSet).mockReturnValue(true);
    await expect(choose("ABCD-EFGH")).resolves.toMatchObject({ ok: false, error: expect.stringContaining("already set") });
    expect(codeMatches).not.toHaveBeenCalled();
  });
});
