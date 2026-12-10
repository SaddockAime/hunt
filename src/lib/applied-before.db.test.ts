import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { appliedBefore, appliedBeforeLine, loadAppliedBefore } from "./applied-before";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});

const prisma = () => db.client!;

beforeEach(async () => {
  await resetDatabase(prisma());
  await prisma().application.createMany({
    data: [
      { id: "old", company: "Ledgerly GmbH", role: "Intern", status: "REJECTED", sentAt: new Date("2025-02-01T12:00:00Z"), archivedAt: new Date("2025-06-01T00:00:00Z") },
      { id: "recent", company: "ledgerly", role: "", title: "Product Designer · Ledgerly", status: "SENT", sentAt: new Date("2026-10-03T12:00:00Z") },
      { id: "draft", company: "Ledgerly", role: "Backend Engineer" },
      { id: "other", company: "Kestrel Maps", role: "Mobile Designer", status: "SENT", sentAt: new Date("2026-09-01T12:00:00Z") },
      { id: "nameless", company: "", role: "Something", status: "SENT", sentAt: new Date("2026-09-01T12:00:00Z") },
    ],
  });
});
afterAll(() => prisma().$disconnect());

describe("applied before (hunt)", () => {
  it("finds what was sent to the same company, however its name is written, newest first, archived ones too", async () => {
    expect(await appliedBefore("Ledgerly AG")).toEqual([
      { id: "recent", role: "Product Designer · Ledgerly", on: "3 Oct 2026" },
      { id: "old", role: "Intern", on: "1 Feb 2025" },
    ]);
  });

  it("never counts a draft, the application being looked at, or one without a company", async () => {
    expect(await appliedBefore("Ledgerly", ["recent"])).toEqual([{ id: "old", role: "Intern", on: "1 Feb 2025" }]);
    expect(await appliedBefore("Northwind")).toEqual([]);
    expect(await appliedBefore("")).toEqual([]);
    expect(await appliedBefore("   ")).toEqual([]);
  });

  it("looks several companies up at once, by their key", async () => {
    const found = await loadAppliedBefore(["Kestrel Maps GmbH", "Ledgerly", "Northwind"]);
    expect([...found.keys()].sort()).toEqual(["kestrel maps", "ledgerly"]);
    expect(found.get("kestrel maps")).toEqual([{ id: "other", role: "Mobile Designer", on: "1 Sep 2026" }]);
  });
});

describe("appliedBeforeLine", () => {
  const latest = { id: "a", role: "Product Designer", on: "3 Oct 2026" };
  it("says the latest, and how many came before it", () => {
    expect(appliedBeforeLine("Ledgerly", [])).toBe("");
    expect(appliedBeforeLine("Ledgerly", [latest])).toBe("You applied to Ledgerly for Product Designer on 3 Oct 2026.");
    expect(appliedBeforeLine("Ledgerly", [latest, latest])).toBe("You applied to Ledgerly for Product Designer on 3 Oct 2026, and once before that.");
    expect(appliedBeforeLine(" ", [latest, latest, latest])).toBe("You applied to this company for Product Designer on 3 Oct 2026, and 2 times before that.");
  });
});
