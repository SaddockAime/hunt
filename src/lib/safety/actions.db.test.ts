import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { checkEmployerNow, neverShowCompany, showCompanyAgain } from "./actions";
import { checkEmployer, employerCheckFor } from "./employer";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(async () => ({ id: "s" })) }));
vi.mock("./employer", () => ({ checkEmployer: vi.fn(async () => ({ company: "new" })), employerCheckFor: vi.fn(async () => ({ company: "kept" })) }));
const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});

const prisma = () => db.client!;

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

describe("the safety actions (hunt)", () => {
  it("gives the last month's employer check, or a new one when asked again", async () => {
    const input = { company: "Acme Relief", url: "https://jobs.example/1", description: "Field officer." };
    expect(await checkEmployerNow(input)).toMatchObject({ ok: true, data: { company: "kept" } });
    expect(employerCheckFor).toHaveBeenCalledWith(input);
    expect(await checkEmployerNow({ ...input, again: true })).toMatchObject({ ok: true, data: { company: "new" } });
    expect(checkEmployer).toHaveBeenCalledWith(input);
  });

  it("blocks a company by name and unblocks it, saying so", async () => {
    await prisma().posting.create({ data: { source: "JSEARCH", externalId: "a", title: "Role", company: "Shady Deals Ltd", matchCompany: "shady deals" } });
    const blocked = await neverShowCompany({ name: " Shady Deals " });
    expect(blocked).toMatchObject({ ok: true, data: { dismissed: 1 }, toast: "You won't see Shady Deals again. Unblock it in Settings → Job sources." });
    const row = await prisma().blockedCompany.findFirstOrThrow();
    expect(row).toMatchObject({ companyKey: "shady deals", name: "Shady Deals" });

    expect(await showCompanyAgain({ id: row.id })).toMatchObject({ ok: true, toast: "Unblocked. Its postings can show up again." });
    expect(await prisma().blockedCompany.count()).toBe(0);
  });

  it("refuses a name that names no company", async () => {
    expect(await neverShowCompany({ name: "— … —" })).toEqual({ ok: false, error: "This posting names no company to block." });
    expect(await neverShowCompany({ name: "   " })).toMatchObject({ ok: false });
  });
});
