import { beforeEach, describe, expect, it, vi } from "vitest";

import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { sendResetLink, useResetLink as resetWithLink } from "@/lib/auth/password-reset";
import { startSession } from "@/lib/auth/session";
import { canSendMail } from "@/lib/server-mail";

import { askForResetLink, chooseNewPassword } from "./actions";

const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", () => ({ after: (work: () => unknown) => later.push(work) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(), startSession: vi.fn() }));
vi.mock("@/lib/auth/login-throttle", () => ({ startLoginAttempt: vi.fn() }));
vi.mock("@/lib/auth/known-browser", () => ({ knownBrowser: vi.fn(async () => null), rememberBrowser: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth/password-reset", () => ({ sendResetLink: vi.fn(), useResetLink: vi.fn() }));
vi.mock("@/lib/server-mail", () => ({ canSendMail: vi.fn() }));
vi.mock("@/lib/auth/users", async () => {
  const { z } = await import("zod");
  return { emailSchema: z.string().trim().toLowerCase().pipe(z.email("Enter your email address.")) };
});

const succeeded = vi.fn();
const user = { id: "user-1" } as NonNullable<Awaited<ReturnType<typeof resetWithLink>>>;
const choose = (password: string, confirm = password) => chooseNewPassword({ token: "token", password, confirm });

describe("Forgot your password (hunt)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    later.length = 0;
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: true, succeeded });
    vi.mocked(canSendMail).mockReturnValue(true);
    vi.mocked(resetWithLink).mockResolvedValue(user);
  });

  it("sends the link after the answer, which is the same for any email", async () => {
    await expect(askForResetLink({ email: " Jane@Example.org " })).resolves.toEqual({
      ok: true,
      data: { done: "If that email has an account, a link is on its way. It works for an hour." },
    });
    expect(sendResetLink).not.toHaveBeenCalled();
    for (const work of later) await work();
    expect(sendResetLink).toHaveBeenCalledWith("jane@example.org");
    // Counted apart from sign-ins, and never cleared.
    expect(startLoginAttempt).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ account: "reset:jane@example.org" }));
    expect(succeeded).not.toHaveBeenCalled();
  });

  it("says the link is in the log when this copy sends no mail", async () => {
    vi.mocked(canSendMail).mockReturnValue(false);
    await expect(askForResetLink({ email: "jane@example.org" })).resolves.toMatchObject({ data: { done: expect.stringContaining("hunt's log") } });
  });

  it("sends nothing for something that isn't an email, or after too many tries", async () => {
    await expect(askForResetLink({ email: "jane" })).resolves.toEqual({ ok: false, error: "Enter your email address." });
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: false, waitMs: 60_000 });
    await expect(askForResetLink({ email: "jane@example.org" })).resolves.toMatchObject({ ok: false });
    expect(later).toEqual([]);
  });

  it("with a working link, saves the new password and signs in", async () => {
    await expect(choose("new password")).resolves.toEqual({ ok: true, data: { redirectTo: "/" } });
    expect(resetWithLink).toHaveBeenCalledWith("token", "new password");
    expect(startSession).toHaveBeenCalledWith(user, { persistent: false });
  });

  it("refuses a link that was used or is too old", async () => {
    vi.mocked(resetWithLink).mockResolvedValue(null);
    await expect(choose("new password")).resolves.toMatchObject({ ok: false, error: expect.stringContaining("Ask for a new one") });
    expect(startSession).not.toHaveBeenCalled();
  });

  it("checks the new password before using the link up", async () => {
    await expect(choose("short")).resolves.toMatchObject({ ok: false });
    await expect(choose("new password", "other password")).resolves.toMatchObject({ ok: false });
    expect(resetWithLink).not.toHaveBeenCalled();
  });
});
