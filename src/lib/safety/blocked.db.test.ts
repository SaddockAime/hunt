import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { FoundPosting } from "@/lib/job-search/search";
import { keepFound } from "@/lib/library";
import { createTestClient, resetDatabase, TEST_USER_ID } from "@/test/db";

import { blockCompany, blockedCompanyKeys, listBlockedCompanies, unblockCompany } from "./blocked";

vi.mock("server-only", () => ({}));
const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});

const prisma = () => db.client!;
const now = new Date("2026-12-10T12:00:00Z");
const posting = (id: string, company: string): FoundPosting => ({
  source: "JSEARCH",
  externalId: id,
  title: `Role ${id}`,
  company,
  place: "Kigali",
  remote: false,
  salary: "",
  postedAt: "2026-12-09T00:00:00Z",
  url: `https://jobs.example/${id}`,
  via: "",
  description: `Role ${id} at ${company}.`,
  complete: true,
});

beforeEach(async () => {
  await resetDatabase(prisma());
  await prisma().postingSearch.create({ data: { id: "s1", query: {}, portals: [], postings: [] } });
});
afterAll(() => prisma().$disconnect());

describe("blocking a company (hunt)", () => {
  it("dismisses its open postings and the agent's finds, whatever way its name is written, and leaves applications alone", async () => {
    await keepFound("s1", "JSEARCH", [posting("a", "Shady Deals Ltd"), posting("b", "SHADY DEALS"), posting("c", "Acme Relief"), posting("d", "Shady Deals")], { now });
    const application = await prisma().application.create({ data: { title: "Role d", company: "Shady Deals" } });
    await prisma().posting.update({ where: { userId_source_externalId: { userId: TEST_USER_ID, source: "JSEARCH", externalId: "d" } }, data: { applicationId: application.id } });
    await prisma().agentCandidate.create({ data: { source: "JSEARCH", externalId: "a", dedupeKey: "a", title: "Role a", company: "Shady Deals Ltd", score: 80, description: "x" } });
    await prisma().agentCandidate.create({ data: { source: "JSEARCH", externalId: "c", dedupeKey: "c", title: "Role c", company: "Acme Relief", score: 80, description: "x" } });

    expect(await blockCompany(" Shady Deals Ltd ", now)).toEqual({ dismissed: 2 });
    expect((await prisma().posting.findMany({ orderBy: { externalId: "asc" } })).map((row) => [row.externalId, row.dismissedAt !== null])).toEqual([["a", true], ["b", true], ["c", false], ["d", false]]);
    expect((await prisma().agentCandidate.findMany({ orderBy: { externalId: "asc" } })).map((row) => [row.externalId, row.status])).toEqual([["a", "DISMISSED"], ["c", "SCORED"]]);
    expect(await blockedCompanyKeys()).toEqual(new Set(["shady deals"]));
    expect((await listBlockedCompanies()).map((row) => row.name)).toEqual(["Shady Deals Ltd"]);
    // Twice is once.
    expect(await blockCompany("shady deals", now)).toEqual({ dismissed: 0 });
    expect(await prisma().blockedCompany.count()).toBe(1);
    expect(await blockCompany("  ", now)).toBeNull();
  });

  it("has what a later search finds from it arrive dismissed, until it's unblocked", async () => {
    await blockCompany("Shady Deals", now);
    await keepFound("s1", "JSEARCH", [posting("e", "Shady Deals GmbH"), posting("f", "Acme Relief")], { now });
    expect((await prisma().posting.findMany({ orderBy: { externalId: "asc" } })).map((row) => [row.externalId, row.dismissedAt !== null, row.seenAt !== null])).toEqual([["e", true, true], ["f", false, false]]);

    const [blocked] = await listBlockedCompanies();
    await unblockCompany(blocked.id);
    await keepFound("s1", "JSEARCH", [posting("g", "Shady Deals")], { now });
    expect((await prisma().posting.findUniqueOrThrow({ where: { userId_source_externalId: { userId: TEST_USER_ID, source: "JSEARCH", externalId: "g" } } })).dismissedAt).toBeNull();
    // What was dismissed stays so.
    expect((await prisma().posting.findUniqueOrThrow({ where: { userId_source_externalId: { userId: TEST_USER_ID, source: "JSEARCH", externalId: "e" } } })).dismissedAt).not.toBeNull();
  });
});
