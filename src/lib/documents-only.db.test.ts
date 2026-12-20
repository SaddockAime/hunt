import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../prisma/seed/built-ins";
import { seedDemo } from "../../prisma/seed/demo";

import { searchJump } from "@/app/(app)/jump/jump-search";

import { countApplyQueue } from "./apply-queue";
import { loadApplicationRows } from "./applications-data";
import { DEFAULT_SORT } from "./applications-list";
import { loadDashboardApplications } from "./dashboard-data";
import { applicationChoices } from "./google/inbox-data";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

const prisma = () => db.client!;
const now = new Date(2026, 8, 28, 12);
const SET = "set-of-documents";

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await seedDemo(prisma(), { now });
  // A set made for a kind of role, with a company and a closing date as a pasted description can give it.
  await prisma().application.create({
    data: {
      id: SET,
      documentsOnly: true,
      title: "Zebra programme officer",
      company: "Zebra Trust",
      role: "Zebra programme officer",
      postingUrl: "https://zebra.example/jobs/1",
      deadline: new Date("2026-10-05T00:00:00Z"),
      documents: { create: { kind: "RESUME", units: [] } },
    },
  });
});
afterAll(() => prisma().$disconnect());

describe("a set of documents stays out of the tracker", () => {
  it("is not on the board or the table, archived or not", async () => {
    const options = { now, quietDays: 7, timeZone: "Europe/Berlin" };
    for (const archived of [false, true]) {
      const rows = await loadApplicationRows({ archived, sort: DEFAULT_SORT }, options);
      expect(rows.some((row) => row.id === SET)).toBe(false);
    }
  });

  it("is not on the dashboard", async () => {
    expect((await loadDashboardApplications()).some((row) => row.id === SET)).toBe(false);
  });

  it("is not waiting in the Apply queue, though it is a draft with a document", async () => {
    const before = await countApplyQueue();
    await prisma().application.update({ where: { id: SET }, data: { documentsOnly: false } });
    expect(await countApplyQueue()).toBe(before + 1);
  });

  it("is not a choice for linking a mail", async () => {
    expect((await applicationChoices()).some((choice) => choice.id === SET)).toBe(false);
  });

  it("is found by the jump search under Documents, not Applications", async () => {
    const groups = await searchJump("Zebra");
    // Not among the applications, but found under Documents, which opens it there.
    expect(groups.find((group) => group.label === "Applications")?.results.some((result) => result.id.includes(SET))).toBeFalsy();
    expect(groups.find((group) => group.label === "Documents")?.results).toEqual([expect.objectContaining({ id: `document-set:${SET}`, href: `/documents/${SET}` })]);
  });
});
