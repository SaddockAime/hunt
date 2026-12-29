import { beforeEach, describe, expect, it, vi } from "vitest";

import { knownBrowser, rememberBrowser } from "@/lib/auth/known-browser";
import { startLoginAttempt } from "@/lib/auth/login-throttle";
import { verifyPassword } from "@/lib/auth/password-hash";
import { startSession } from "@/lib/auth/session";
import { readTwoStep, secondStepPasses } from "@/lib/auth/two-step";
import { userByEmail } from "@/lib/auth/users";
import { currentUserId } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { loadProfileName } from "@/lib/profile-data";

import { signIn, signInWithForm } from "./actions";
import { loginMessages } from "./messages";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "10.0.0.1, 203.0.113.7" }) }));
vi.mock("next/navigation", () => ({
  unstable_rethrow: () => {},
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(), startSession: vi.fn() }));
vi.mock("@/lib/auth/login-throttle", () => ({ startLoginAttempt: vi.fn() }));
vi.mock("@/lib/auth/known-browser", () => ({ knownBrowser: vi.fn(async () => null), rememberBrowser: vi.fn() }));
vi.mock("@/lib/auth/password-hash", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/password-hash")>()),
  hashPassword: vi.fn(async () => "nobody's hash"),
  verifyPassword: vi.fn(),
}));
vi.mock("@/lib/auth/users", () => ({ userByEmail: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/profile-data", () => ({ loadProfileName: vi.fn() }));
vi.mock("@/lib/auth/two-step", () => ({ readTwoStep: vi.fn(() => null), secondStepPasses: vi.fn(async () => true) }));

const user = { id: "user-1", email: "jane@example.org", passwordHash: "jane's hash", twoStep: null, disabledAt: null } as NonNullable<Awaited<ReturnType<typeof userByEmail>>>;
const succeeded = vi.fn();
const letThrough = () => vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: true, succeeded });

const credentials = (password = "correct horse") => ({ email: "jane@example.org", password, remember: false });

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  letThrough();
  vi.mocked(userByEmail).mockImplementation((async (email: string) => (email.trim().toLowerCase() === user.email ? user : null)) as unknown as typeof userByEmail);
  vi.mocked(verifyPassword).mockImplementation(async (candidate, hash) => candidate === "correct horse" && hash === user.passwordHash);
  vi.mocked(loadProfileName).mockResolvedValue("Jane Doe");
  vi.mocked(readTwoStep).mockReturnValue(null);
  vi.mocked(secondStepPasses).mockResolvedValue(true);
});

describe("signIn", () => {
  it("asks for the email and password when one is missing, without counting it as an attempt", async () => {
    await expect(signIn(credentials(""))).resolves.toEqual({ ok: false, error: loginMessages.empty });
    await expect(signIn({ ...credentials(), email: "  " })).resolves.toEqual({ ok: false, error: loginMessages.empty });
    expect(startSession).not.toHaveBeenCalled();
    expect(startLoginAttempt).not.toHaveBeenCalled();
  });

  it("counts the attempt for the client's IP and the account before checking the password, and refuses a wrong one (#329)", async () => {
    vi.mocked(verifyPassword).mockImplementation(async () => {
      expect(startLoginAttempt).toHaveBeenCalledWith(prisma, { ip: "203.0.113.7", account: "jane@example.org", browser: null, ipTrusted: false });
      return false;
    });
    await expect(signIn({ ...credentials("hunter2"), email: " Jane@Example.org " })).resolves.toEqual({ ok: false, error: loginMessages.wrong });
    expect(verifyPassword).toHaveBeenCalled();
    expect(succeeded).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
    expect(rememberBrowser).not.toHaveBeenCalled();
  });

  it("answers an unknown email like a wrong password, after the same check", async () => {
    await expect(signIn({ ...credentials(), email: "nobody@example.org" })).resolves.toEqual({ ok: false, error: loginMessages.wrong });
    expect(verifyPassword).toHaveBeenCalledWith("correct horse", "nobody's hash");
    expect(startSession).not.toHaveBeenCalled();
  });

  it("refuses an account that was turned off, only after the right password", async () => {
    vi.mocked(userByEmail).mockResolvedValue({ ...user, disabledAt: new Date() });
    await expect(signIn(credentials())).resolves.toEqual({ ok: false, error: loginMessages.off });
    await expect(signIn(credentials("hunter2"))).resolves.toEqual({ ok: false, error: loginMessages.wrong });
    expect(startSession).not.toHaveBeenCalled();
  });

  it("refuses to even check the password while blocked", async () => {
    vi.mocked(startLoginAttempt).mockResolvedValue({ allowed: false, waitMs: 29_500 });
    await expect(signIn(credentials())).resolves.toEqual({ ok: false, error: "Too many attempts. Try again in 30 seconds." });
    expect(verifyPassword).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it("starts the account's session, resets the counters and welcomes the user by first name", async () => {
    vi.mocked(loadProfileName).mockImplementation(async () => {
      // The name is read as the account signing in, which has no session yet.
      expect(await currentUserId()).toBe(user.id);
      return "Jane Doe";
    });
    await expect(signIn({ ...credentials(), remember: true, next: "/applications/abc" })).resolves.toEqual({
      ok: true,
      data: { redirectTo: "/applications/abc" },
      toast: "Welcome back, Jane.",
    });
    expect(succeeded).toHaveBeenCalledOnce();
    expect(startSession).toHaveBeenCalledWith(user, { persistent: true });
    expect(rememberBrowser).toHaveBeenCalledWith(user);
  });

  it("counts a browser that signed in before for itself (#334)", async () => {
    vi.mocked(knownBrowser).mockResolvedValueOnce("b-1");
    await signIn(credentials());
    expect(knownBrowser).toHaveBeenCalledWith(user);
    expect(startLoginAttempt).toHaveBeenCalledWith(prisma, { ip: "203.0.113.7", account: "jane@example.org", browser: "b-1", ipTrusted: false });
  });

  it("says 'there' before the profile has a name, and ignores unsafe redirects", async () => {
    vi.mocked(loadProfileName).mockResolvedValue("");
    await expect(signIn({ ...credentials(), next: "https://evil.example" })).resolves.toMatchObject({ data: { redirectTo: "/" }, toast: "Welcome back, there." });
    expect(startSession).toHaveBeenCalledWith(user, { persistent: false });
  });
});

describe("signInWithForm", () => {
  const fields = (password: string) => ({ email: "jane@example.org", password });

  it("returns the error and the email for the page to show", async () => {
    await expect(signInWithForm(null, form(fields("hunter2")))).resolves.toEqual({ error: loginMessages.wrong, email: "jane@example.org" });
    await expect(signInWithForm(null, form({}))).resolves.toEqual({ error: loginMessages.empty, email: "" });
    expect(startSession).not.toHaveBeenCalled();
  });

  it("signs in and goes on to the next page", async () => {
    await expect(signInWithForm(null, form({ ...fields("correct horse"), remember: "on", next: "/profile" }))).rejects.toThrow("redirect /profile");
    expect(startSession).toHaveBeenCalledWith(user, { persistent: true });
  });

  it("goes to the dashboard when there's no next page, and remembers only when ticked", async () => {
    await expect(signInWithForm({ error: loginMessages.wrong, email: "" }, form(fields("correct horse")))).rejects.toThrow(/^redirect \/$/);
    expect(startSession).toHaveBeenCalledWith(user, { persistent: false });
  });
});

describe("two-step sign-in (hunt)", () => {
  beforeEach(() => {
    vi.mocked(secondStepPasses).mockImplementation(async (_user, code) => code === "123456");
  });

  it("asks for the code after the right password, and starts no session without it", async () => {
    await expect(signIn(credentials())).resolves.toEqual({ ok: false, error: loginMessages.needCode });
    await expect(signIn({ ...credentials(), code: "999999" })).resolves.toEqual({ ok: false, error: loginMessages.wrongCode });
    expect(startSession).not.toHaveBeenCalled();
    // A wrong code counts as a failed attempt, as a wrong password does.
    expect(succeeded).not.toHaveBeenCalled();
  });

  it("signs nobody in while the saved two-step settings can't be read, and says how to reset them", async () => {
    vi.mocked(readTwoStep).mockReturnValue("unreadable");
    await expect(signIn({ ...credentials(), code: "123456" })).resolves.toEqual({ ok: false, error: loginMessages.twoStepUnreadable });
    expect(loginMessages.twoStepUnreadable).toContain("Forgot your password?");
    expect(startSession).not.toHaveBeenCalled();
    // Only after the right password: a stranger learns nothing from it.
    await expect(signIn(credentials("hunter2"))).resolves.toEqual({ ok: false, error: loginMessages.wrong });
  });

  it("doesn't check a code when the password is wrong", async () => {
    await expect(signIn({ ...credentials("hunter2"), code: "123456" })).resolves.toEqual({ ok: false, error: loginMessages.wrong });
    expect(secondStepPasses).not.toHaveBeenCalled();
  });

  it("signs in with the password and the code, from the page's own form too", async () => {
    await expect(signIn({ ...credentials(), code: "123456" })).resolves.toMatchObject({ ok: true });
    expect(succeeded).toHaveBeenCalled();
    await expect(signInWithForm(null, form({ email: "jane@example.org", password: "correct horse", code: "123456" }))).rejects.toThrow(/^redirect \/$/);
  });
});
