import { beforeEach, describe, expect, it, vi } from "vitest";

import { takeInvite } from "@/lib/auth/invites";
import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { startSession } from "@/lib/auth/session";
import { createUser, EmailTaken, hasAccounts } from "@/lib/auth/users";
import { loadInstallSettings } from "@/lib/settings-data";

import { signUp } from "./actions";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(), startSession: vi.fn() }));
vi.mock("@/lib/auth/login-throttle", () => ({ startLoginAttempt: vi.fn() }));
vi.mock("@/lib/auth/known-browser", () => ({ knownBrowser: vi.fn(async () => null), rememberBrowser: vi.fn() }));
vi.mock("@/lib/auth/invites", () => ({ takeInvite: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: (work: (tx: object) => unknown) => work({}) } }));
vi.mock("@/lib/settings-data", () => ({ loadInstallSettings: vi.fn() }));
vi.mock("@/lib/auth/users", async () => {
  const { z } = await import("zod");
  class EmailTaken extends Error {}
  return { emailSchema: z.string().trim().toLowerCase().pipe(z.email("Enter your email address.")), hasAccounts: vi.fn(), createUser: vi.fn(), EmailTaken };
});

const user = { id: "user-2" } as Awaited<ReturnType<typeof createUser>>;
const account = { invite: "a-code", email: "jane@example.org", password: "first password", confirm: "first password" };

describe("signing up (hunt)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hasAccounts).mockResolvedValue(true);
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: true, succeeded: vi.fn() });
    vi.mocked(loadInstallSettings).mockResolvedValue({ signUpOpen: false } as Awaited<ReturnType<typeof loadInstallSettings>>);
    vi.mocked(takeInvite).mockResolvedValue(true);
    vi.mocked(createUser).mockResolvedValue(user);
  });

  it("uses an invite to make an ordinary account, and signs in", async () => {
    await expect(signUp(account)).resolves.toEqual({ ok: true, data: { redirectTo: "/welcome" } });
    expect(takeInvite).toHaveBeenCalledWith("a-code", expect.anything());
    expect(createUser).toHaveBeenCalledWith({ email: "jane@example.org", password: "first password" }, expect.anything());
    expect(startSession).toHaveBeenCalledWith(user, { persistent: true });
  });

  it("refuses without a working invite, unless sign-up is open", async () => {
    vi.mocked(takeInvite).mockResolvedValue(false);
    await expect(signUp(account)).resolves.toMatchObject({ ok: false, error: expect.stringContaining("invite code") });
    expect(createUser).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();

    vi.mocked(loadInstallSettings).mockResolvedValue({ signUpOpen: true } as Awaited<ReturnType<typeof loadInstallSettings>>);
    await expect(signUp({ ...account, invite: "" })).resolves.toMatchObject({ ok: true });
  });

  it("counts every try, and stops after too many", async () => {
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: false, waitMs: 60_000 });
    await expect(signUp(account)).resolves.toMatchObject({ ok: false });
    expect(createUser).not.toHaveBeenCalled();
  });

  it("is refused before the first account, and says when the email has one already", async () => {
    vi.mocked(createUser).mockRejectedValue(new EmailTaken());
    await expect(signUp(account)).resolves.toMatchObject({ ok: false, error: expect.stringContaining("has an account already") });

    vi.mocked(hasAccounts).mockResolvedValue(false);
    await expect(signUp(account)).resolves.toMatchObject({ ok: false, error: expect.stringContaining("no first account") });
    expect(startSession).not.toHaveBeenCalled();
  });
});
