import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { appliedCsv, appliedFileName, loadApplied } from "./applied-list";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});

const prisma = () => db.client!;

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

describe("where I applied, as a file (hunt)", () => {
  it("lists what was sent, the latest first, archived ones too, and no drafts", async () => {
    await prisma().application.createMany({
      data: [
        { id: "a", company: "Ledgerly", role: "Designer", postingUrl: "https://ledgerly.example/jobs/1", status: "INTERVIEW", sentAt: new Date("2026-11-02T23:30:00Z"), sentVia: "PORTAL", updatedAt: new Date("2026-11-20T10:00:00Z") },
        { id: "b", company: " Kestrel Maps ", title: "Mobile designer", role: "", postingUrl: "javascript:alert(1)", status: "REJECTED", sentAt: new Date("2026-11-10T09:00:00Z"), archivedAt: new Date("2026-11-30T09:00:00Z"), updatedAt: new Date("2026-11-12T10:00:00Z") },
        { id: "c", company: "Draft Co", status: "DRAFT" },
      ],
    });
    await prisma().statusEvent.create({ data: { applicationId: "a", from: "SENT", to: "INTERVIEW", at: new Date("2026-11-15T10:00:00Z") } });

    expect(await loadApplied("Africa/Kigali")).toEqual([
      { company: "Kestrel Maps", role: "Mobile designer", sentOn: "2026-11-10", how: "", link: "", status: "Rejected (archived)", lastChange: "2026-11-12" },
      // 23:30 UTC is already the 3rd in Kigali.
      { company: "Ledgerly", role: "Designer", sentOn: "2026-11-03", how: "On their site", link: "https://ledgerly.example/jobs/1", status: "Interview", lastChange: "2026-11-15" },
    ]);
  });

  it("writes a CSV a spreadsheet reads as text, never as a formula", () => {
    const csv = appliedCsv([
      { company: 'Acme, "the best"', role: "=HYPERLINK(\"https://evil.example\")", sentOn: "2026-11-03", how: "By email", link: "https://acme.example", status: "Sent", lastChange: "2026-11-03" },
      { company: "+250 Jobs", role: "Line one\nline two", sentOn: "2026-11-01", how: "", link: "", status: "Sent", lastChange: "2026-11-01" },
    ]);
    expect(csv.startsWith("﻿Company,Role,Sent on,How,Link,Status,Last change\r\n")).toBe(true);
    const [, first, second] = csv.split("\r\n");
    expect(first).toBe(`"Acme, ""the best""","'=HYPERLINK(""https://evil.example"")",2026-11-03,By email,https://acme.example,Sent,2026-11-03`);
    expect(second).toBe(`'+250 Jobs,"Line one\nline two",2026-11-01,,,Sent,2026-11-01`);
    expect(appliedCsv([])).toBe("﻿Company,Role,Sent on,How,Link,Status,Last change\r\n");
  });

  it("names the file by its day", () => {
    expect(appliedFileName(new Date(2026, 11, 3))).toBe("hunt-applied-2026-12-03.csv");
  });
});
