import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadProfileSettings } from "@/lib/profiles";

import { createTestClient, resetDatabase, TEST_PROFILE_ID, TEST_USER_ID } from "@/test/db";

import { seedBuiltIns } from "../../../../prisma/seed/built-ins";

import { deleteTheme, saveResumeSections, setBaseTheme } from "./actions";

// The actions run against the test database, signed in.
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
const baseThemeId = async () => (await loadProfileSettings()).baseThemeId;

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
});
afterAll(() => prisma().$disconnect());

/** One of the test profile's own settings as stored (E24-1), or undefined when it's not set. */
const storedProfileSetting = async (key: string) =>
  ((await prisma().profile.findUniqueOrThrow({ where: { id: TEST_PROFILE_ID } })).settings as Record<string, string>)[key];

describe("setBaseTheme", () => {
  it("makes a theme the base resume theme", async () => {
    expect(await setBaseTheme({ profileId: TEST_PROFILE_ID, id: "modern" })).toEqual({ ok: true, data: null });
    expect(await baseThemeId()).toBe("modern");
  });

  it("refuses a theme that doesn't exist", async () => {
    expect(await setBaseTheme({ profileId: TEST_PROFILE_ID, id: "gone" })).toMatchObject({ ok: false, error: expect.stringMatching(/doesn't exist/) });
    expect(await baseThemeId()).toBe("editorial");
  });
});

/** A theme of the user's own, as made before the theme builder went: they can still be used and deleted. */
const customTheme = () => prisma().theme.create({ data: { name: "Modern copy", headFont: "GEIST", bodyFont: "GEIST", accent: "#2f5d8a", userId: TEST_USER_ID } });

describe("deleteTheme", () => {
  it("deletes a custom theme: its documents lose the link, and the base falls back to Editorial", async () => {
    const { id } = await customTheme();
    await setBaseTheme({ profileId: TEST_PROFILE_ID, id });
    const application = await prisma().application.create({ data: { title: "Designer · Acme", company: "Acme" } });
    await prisma().document.create({ data: { applicationId: application.id, kind: "RESUME", units: [], themeId: id } });

    expect(await deleteTheme({ profileId: TEST_PROFILE_ID, id })).toEqual({ ok: true, data: { baseThemeId: "editorial" }, toast: "Deleted “Modern copy”." });
    expect(await prisma().theme.findUnique({ where: { id } })).toBeNull();
    expect((await prisma().document.findFirstOrThrow()).themeId).toBeNull();
    expect(await baseThemeId()).toBe("editorial");
  });

  it("keeps the base theme when another theme is deleted, and never deletes a built-in", async () => {
    const { id } = await customTheme();
    await setBaseTheme({ profileId: TEST_PROFILE_ID, id: "technical" });
    expect(await deleteTheme({ profileId: TEST_PROFILE_ID, id })).toMatchObject({ ok: true, data: { baseThemeId: "technical" } });
    expect(await deleteTheme({ profileId: TEST_PROFILE_ID, id: "editorial" })).toEqual({ ok: false, error: "Built-in themes can't be deleted." });
  });
});

describe("the base resume's sections (#297)", () => {
  it("saves the base resume's order", async () => {
    await saveResumeSections({ profileId: TEST_PROFILE_ID, order: ["skills", "summary"], off: ["projects"] });
    expect(await storedProfileSetting("resumeSections")).toBe(JSON.stringify({ order: ["skills", "summary"], off: ["projects"] }));
  });
});
