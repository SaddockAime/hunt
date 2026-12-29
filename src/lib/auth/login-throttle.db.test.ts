import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { clientIp, trustsProxy } from "./client-ip";
import { accountKey, browserKey, ipKey, type LoginClient, startLoginAttempt } from "./login-throttle";

const db = createTestClient();
const start = new Date("2026-09-28T09:00:00Z");
const at = (seconds: number) => new Date(start.getTime() + seconds * 1000);

beforeEach(() => resetDatabase(db));
afterAll(() => db.$disconnect());

/** A browser that never signed in here, at `ip`. */
const newBrowser = (ip: string, account = "ann@example.org"): LoginClient => ({ ip, account, browser: null });

/** Attempts that all get the password wrong, one after another. */
async function failTimes(client: LoginClient | string, count: number, from = 0) {
  const who = typeof client === "string" ? newBrowser(client) : client;
  for (let i = 0; i < count; i++) expect((await startLoginAttempt(db, who, at(from + i))).allowed).toBe(true);
}

/** Tries once at `seconds`: 0 when let through (and counted), otherwise the wait. */
async function tryAt(client: LoginClient | string, seconds: number) {
  const attempt = await startLoginAttempt(db, typeof client === "string" ? newBrowser(client) : client, at(seconds));
  return attempt.allowed ? 0 : { waitMs: attempt.waitMs };
}

const failures = async (key: string) => (await db.loginThrottle.findUnique({ where: { key } }))?.failures ?? null;

/** Fails the account's limit, each time from another address. */
async function blockAccount() {
  for (let i = 0; i < 30; i++) await failTimes(`10.0.0.${i}`, 1, i);
}

describe("login throttle", () => {
  it("blocks an IP for 30 s after five quick attempts, without affecting other IPs", async () => {
    await failTimes("203.0.113.7", 5);
    expect(await tryAt("203.0.113.7", 5)).toEqual({ waitMs: 29_000 });
    expect(await tryAt("198.51.100.2", 5)).toBe(0);
    // A refused attempt doesn't count: the block isn't made longer.
    expect(await tryAt("203.0.113.7", 6)).toEqual({ waitMs: 28_000 });
    expect(await tryAt("203.0.113.7", 34)).toBe(0);
  });

  it("lets only as many attempts through as the limit allows when they come at once (#329)", async () => {
    const burst = await Promise.all(Array.from({ length: 12 }, () => startLoginAttempt(db, newBrowser("203.0.113.7"), at(0))));
    expect(burst.filter((attempt) => attempt.allowed)).toHaveLength(5);
    expect(await failures(ipKey("203.0.113.7"))).toBe(5);
  });

  it("lets 30 through for one account from many IPs at once (faked X-Forwarded-For), then blocks it", async () => {
    const burst = await Promise.all(Array.from({ length: 40 }, (_, i) => startLoginAttempt(db, newBrowser(`10.0.0.${i}`), at(0))));
    expect(burst.filter((attempt) => attempt.allowed)).toHaveLength(30);
    expect(await tryAt("10.0.0.99", 0)).toEqual({ waitMs: 30_000 });
    // Other people's accounts aren't held to it.
    expect(await tryAt(newBrowser("10.0.0.99", "ben@example.org"), 0)).toBe(0);
  });

  it("starts the IP and the account over after the right password", async () => {
    await failTimes("203.0.113.7", 4);
    const attempt = await startLoginAttempt(db, newBrowser("203.0.113.7"), at(4));
    expect(await failures(accountKey("ann@example.org"))).toBe(5);
    if (!attempt.allowed) throw new Error("refused");
    await attempt.succeeded();
    expect(await failures(ipKey("203.0.113.7"))).toBeNull();
    expect(await failures(accountKey("ann@example.org"))).toBeNull();
  });

  it("prunes rows untouched for a day", async () => {
    await failTimes("203.0.113.7", 1);
    await failTimes("198.51.100.2", 1, 24 * 60 * 60 + 1);
    expect((await db.loginThrottle.findMany({ select: { key: true }, orderBy: { key: "asc" } })).map((row) => row.key)).toEqual([
      accountKey("ann@example.org"),
      ipKey("198.51.100.2"),
    ]);
  });
});

describe("a browser that signed in before (#334)", () => {
  const known = (ip: string): LoginClient => ({ ip, account: "ann@example.org", browser: "b-1" });

  it("isn't stopped by the limit on its account, and doesn't add to it", async () => {
    await blockAccount();
    expect(await tryAt("198.51.100.2", 30)).toMatchObject({ waitMs: expect.any(Number) });
    expect(await tryAt(known("198.51.100.2"), 30)).toBe(0);
    expect(await failures(accountKey("ann@example.org"))).toBe(30);
  });

  it("has a limit of its own, wherever it connects from", async () => {
    for (let i = 0; i < 5; i++) await failTimes(known(`10.0.1.${i}`), 1, i);
    expect(await tryAt(known("10.0.1.99"), 5)).toEqual({ waitMs: 29_000 });
    expect(await tryAt({ ip: "10.0.1.99", account: "ann@example.org", browser: "b-2" }, 5)).toBe(0);
  });

  it("is still held to its IP's limit", async () => {
    await failTimes("203.0.113.7", 5);
    expect(await tryAt(known("203.0.113.7"), 5)).toMatchObject({ waitMs: expect.any(Number) });
  });

  it("starts over, with its IP, after the right password", async () => {
    await failTimes(known("203.0.113.7"), 4);
    const attempt = await startLoginAttempt(db, known("203.0.113.7"), at(4));
    if (!attempt.allowed) throw new Error("refused");
    await attempt.succeeded();
    expect(await failures(browserKey("b-1"))).toBeNull();
    expect(await failures(ipKey("203.0.113.7"))).toBeNull();
  });
});

describe("a browser that signed in before, with no proxy in front (hunt)", () => {
  // The address is only what the client says, so it's left out for a known browser.
  const known = (ip: string): LoginClient => ({ ip, account: "ann@example.org", browser: "b-1", ipTrusted: false });

  it("can't be locked out by someone failing sign-ins under its address", async () => {
    await failTimes("203.0.113.7", 5);
    expect(await tryAt("203.0.113.7", 5)).toMatchObject({ waitMs: expect.any(Number) });
    expect(await tryAt(known("203.0.113.7"), 5)).toBe(0);
  });

  it("still has a limit of its own, and doesn't count against the address", async () => {
    await failTimes(known("203.0.113.7"), 5);
    expect(await tryAt(known("198.51.100.2"), 5)).toMatchObject({ waitMs: expect.any(Number) });
    expect(await failures(ipKey("203.0.113.7"))).toBeNull();
    expect(await failures(accountKey("ann@example.org"))).toBeNull();
  });

  it("starts over after the right password", async () => {
    await failTimes(known("203.0.113.7"), 4);
    const attempt = await startLoginAttempt(db, known("203.0.113.7"), at(4));
    if (!attempt.allowed) throw new Error("refused");
    await attempt.succeeded();
    expect(await failures(browserKey("b-1"))).toBeNull();
  });

  it("a new browser is held to the address and the account's limit, as before", async () => {
    const stranger: LoginClient = { ...newBrowser("203.0.113.7"), ipTrusted: false };
    await failTimes(stranger, 5);
    expect(await tryAt(stranger, 5)).toMatchObject({ waitMs: 29_000 });
    expect(await failures(accountKey("ann@example.org"))).toBe(5);
  });
});

describe("trustsProxy (hunt)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("takes the forwarded address as real only behind a proxy: a public address, or the switch", () => {
    vi.stubEnv("DOSSIER_PUBLIC_URL", "");
    vi.stubEnv("HUNT_TRUST_PROXY", "");
    expect(trustsProxy()).toBe(false);
    vi.stubEnv("HUNT_TRUST_PROXY", "1");
    expect(trustsProxy()).toBe(true);
    vi.stubEnv("HUNT_TRUST_PROXY", "");
    vi.stubEnv("DOSSIER_PUBLIC_URL", "https://hunt.example.org");
    expect(trustsProxy()).toBe(true);
  });
});

describe("clientIp", () => {
  it("takes the last X-Forwarded-For entry", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
