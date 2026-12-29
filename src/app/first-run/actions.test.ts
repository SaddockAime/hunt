import { beforeEach, describe, expect, it, vi } from "vitest";

import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { codeMatches, forgetCode } from "@/lib/auth/owner-code";
import { startSession } from "@/lib/auth/session";
import { createFirstUser, hasAccounts } from "@/lib/auth/users";

import { makeFirstAccount } from "./actions";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(), startSession: vi.fn() }));
vi.mock("@/lib/auth/login-throttle", () => ({ startLoginAttempt: vi.fn() }));
vi.mock("@/lib/auth/known-browser", () => ({ knownBrowser: vi.fn(async () => null), rememberBrowser: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/users", async () => {
  const { z } = await import("zod");
  return { emailSchema: z.string().trim().toLowerCase().pipe(z.email("Enter your email address.")), hasAccounts: vi.fn(), createFirstUser: vi.fn() };
});
vi.mock("@/lib/auth/owner-code", () => ({ CODE_FILE: "setup-code.txt", codeMatches: vi.fn((code: string) => code === "ABCD-EFGH"), forgetCode: vi.fn() }));

const succeeded = vi.fn();
const user = { id: "user-1" } as NonNullable<Awaited<ReturnType<typeof createFirstUser>>>;
const make = (code: string, password = "first password", confirm = password, email = " Jane@Example.org ") => makeFirstAccount({ code, email, password, confirm });

describe("making the first account (hunt)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hasAccounts).mockResolvedValue(false);
    vi.mocked(createFirstUser).mockResolvedValue(user);
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: true, succeeded });
  });

  it("with the setup code, makes the account, uses the code up, signs in and goes to the setup guide", async () => {
    await expect(make("ABCD-EFGH")).resolves.toEqual({ ok: true, data: { redirectTo: "/welcome" } });
    expect(createFirstUser).toHaveBeenCalledWith("jane@example.org", "first password");
    expect(forgetCode).toHaveBeenCalled();
    expect(succeeded).toHaveBeenCalled();
    expect(startSession).toHaveBeenCalledWith(user, { persistent: true });
  });

  it("refuses a wrong code, counted like a sign-in, and saves nothing", async () => {
    await expect(make("AAAA-AAAA")).resolves.toMatchObject({ ok: false, error: expect.stringContaining("setup-code.txt") });
    expect(startLoginAttempt).toHaveBeenCalled();
    expect(succeeded).not.toHaveBeenCalled();
    expect(createFirstUser).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it("checks the email and password before trying the code, so a typo doesn't use up a try", async () => {
    await expect(make("ABCD-EFGH", "short")).resolves.toMatchObject({ ok: false });
    await expect(make("ABCD-EFGH", "first password", "other password")).resolves.toMatchObject({ ok: false });
    await expect(make("ABCD-EFGH", "first password", "first password", "jane")).resolves.toEqual({ ok: false, error: "Enter your email address." });
    expect(startLoginAttempt).not.toHaveBeenCalled();
    expect(codeMatches).not.toHaveBeenCalled();
  });

  it("is refused once someone has an account, even when they got there first", async () => {
    vi.mocked(hasAccounts).mockResolvedValue(true);
    await expect(make("ABCD-EFGH")).resolves.toMatchObject({ ok: false, error: expect.stringContaining("has an account already") });
    expect(codeMatches).not.toHaveBeenCalled();

    vi.mocked(hasAccounts).mockResolvedValue(false);
    vi.mocked(createFirstUser).mockResolvedValue(null);
    await expect(make("ABCD-EFGH")).resolves.toMatchObject({ ok: false, error: expect.stringContaining("has an account already") });
    expect(startSession).not.toHaveBeenCalled();
  });
});
