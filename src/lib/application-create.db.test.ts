import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../prisma/seed/built-ins";

import { createSentApplication } from "./application-create";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});

const prisma = () => db.client!;

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
});
afterAll(() => prisma().$disconnect());

const sent = { posting: "A role.", company: "Acme", role: "Designer", sentOn: "2026-10-01", status: "SENT" as const };

describe("an application keeps the employer's page a job source gave (hunt)", () => {
  it("finds it by the posting's link, so every way of starting one has it", async () => {
    await prisma().posting.create({ data: { id: "p", source: "JSEARCH", externalId: "1", url: "https://board.example/jobs/1", applyUrl: "https://acme.example/careers/1" } });
    const id = await createSentApplication({ ...sent, postingUrl: "https://board.example/jobs/1" });
    expect((await prisma().application.findUniqueOrThrow({ where: { id } })).applyUrl).toBe("https://acme.example/careers/1");
  });

  it("leaves it empty for a link no source gave one for, and for no link", async () => {
    await prisma().posting.create({ data: { id: "p", source: "JSEARCH", externalId: "1", url: "https://board.example/jobs/1", applyUrl: "" } });
    const [other, none] = await Promise.all([
      createSentApplication({ ...sent, postingUrl: "https://board.example/jobs/1" }),
      createSentApplication({ ...sent, postingUrl: "" }),
    ]);
    for (const id of [other, none]) expect((await prisma().application.findUniqueOrThrow({ where: { id } })).applyUrl).toBe("");
  });
});
