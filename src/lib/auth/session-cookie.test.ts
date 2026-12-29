import { beforeEach, describe, expect, it, vi } from "vitest";

import { endSession, getSession, SESSION_COOKIE, SESSION_LIFETIME, startSession, verifySession } from "./session";

const jar = vi.hoisted(() => ({ values: new Map<string, string>(), set: vi.fn(), remove: vi.fn(), proto: null as string | null }));
type Row = { id: string; email: string; admin: boolean; passwordHash: string; twoStep: unknown; disabledAt: Date | null; seenAt: Date | null };
const db = vi.hoisted(() => ({ user: null as Row | null, update: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: async ({ where }: { where: { id: string } }) => (db.user?.id === where.id ? db.user : null), update: db.update } },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.values.has(name) ? { name, value: jar.values.get(name)! } : undefined),
    set: (name: string, value: string, options: object) => {
      jar.values.set(name, value);
      jar.set(name, value, options);
    },
    delete: (name: string) => {
      jar.values.delete(name);
      jar.remove(name);
    },
  }),
  headers: async () => new Headers(jar.proto ? { "x-forwarded-proto": jar.proto } : {}),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/lib/env", () => ({ env: { DOSSIER_SECRET: "s".repeat(32) } }));
// React's per-request cache would keep the first answer across tests.
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

const account = { id: "user-1", email: "ada@example.org", admin: false, passwordHash: "hash", twoStep: null, disabledAt: null, seenAt: new Date() };

beforeEach(() => {
  jar.values.clear();
  jar.set.mockClear();
  jar.remove.mockClear();
  jar.proto = null;
  db.user = { ...account };
  db.update.mockClear();
});

describe("the session cookie (E3-1)", () => {
  it("starts a browser session: an HTTP-only, same-site cookie without an expiry", async () => {
    await startSession(account, { persistent: false });
    expect(jar.set).toHaveBeenCalledWith(SESSION_COOKIE, expect.any(String), { httpOnly: true, sameSite: "lax", path: "/", secure: false });
    expect(await getSession()).toMatchObject({ userId: "user-1", email: "ada@example.org", admin: false, persistent: false });
  });

  it("keeps a remembered session for 30 days, secure behind an HTTPS proxy", async () => {
    jar.proto = "https, http";
    await startSession(account, { persistent: true });
    expect(jar.set).toHaveBeenCalledWith(SESSION_COOKIE, expect.any(String), expect.objectContaining({ secure: true, maxAge: SESSION_LIFETIME.persistent }));
  });

  it("reads no session from a missing or forged cookie", async () => {
    expect(await getSession()).toBeNull();
    jar.values.set(SESSION_COOKIE, "not-a-token");
    expect(await getSession()).toBeNull();
  });

  it("ends every session of an account that's gone, turned off or has a new password or two-step sign-in", async () => {
    await startSession(account, { persistent: true });
    for (const user of [null, { ...account, disabledAt: new Date() }, { ...account, passwordHash: "new-hash" }, { ...account, twoStep: { since: "2026-09-27" } }]) {
      db.user = user;
      expect(await getSession()).toBeNull();
    }
    db.user = { ...account };
    expect(await getSession()).not.toBeNull();
  });

  it("writes when the account was last seen at most once an hour", async () => {
    await startSession(account, { persistent: false });
    await getSession();
    expect(db.update).not.toHaveBeenCalled();
    db.user = { ...account, seenAt: new Date(Date.now() - 61 * 60_000) };
    await getSession();
    expect(db.update).toHaveBeenCalledWith({ where: { id: "user-1" }, data: { seenAt: expect.any(Date) } });
  });

  it("sends visitors without a session to the sign-in page", async () => {
    await expect(verifySession()).rejects.toThrow("redirect /login");
    await startSession(account, { persistent: false });
    await expect(verifySession()).resolves.toMatchObject({ userId: "user-1" });
  });

  it("ends the session by deleting the cookie", async () => {
    await startSession(account, { persistent: false });
    await endSession();
    expect(jar.remove).toHaveBeenCalledWith(SESSION_COOKIE);
    expect(await getSession()).toBeNull();
  });
});
