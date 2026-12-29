import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadSettings } from "@/lib/settings-data";
import { createTestClient, resetDatabase } from "@/test/db";

import { hideGetStarted, rememberDashboardPeriod, rememberQuietDays } from "./actions";

// The dashboard's actions run against the test database, signed in.
const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ userId: "owner", email: "owner@example.org", admin: true, persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const prisma = () => db.client!;

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

describe("the dashboard's settings", () => {
  it("remembers the period (E9-8)", async () => {
    expect(await rememberDashboardPeriod({ period: "90d" })).toEqual({ ok: true, data: null });
    expect((await loadSettings()).dashboardPeriod).toBe("90d");
  });

  it("remembers the follow-up threshold, within reason (E9-9)", async () => {
    expect(await rememberQuietDays({ days: 14 })).toEqual({ ok: true, data: null });
    expect((await loadSettings()).quietDays).toBe(14);
    expect(await rememberQuietDays({ days: 0 })).toMatchObject({ ok: false });
    expect(await rememberQuietDays({ days: 365 })).toMatchObject({ ok: false });
    expect((await loadSettings()).quietDays).toBe(14);
  });

  it("hides the Get started list (hunt)", async () => {
    expect(await hideGetStarted({})).toEqual({ ok: true, data: null });
    expect((await loadSettings()).getStartedHidden).toBe(true);
  });
});
