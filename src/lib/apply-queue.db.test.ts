import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestClient, resetDatabase } from "@/test/db";

import { seedBuiltIns } from "../../prisma/seed/built-ins";
import { seedDemo } from "../../prisma/seed/demo";

import { countApplyQueue, loadApplyQueue } from "./apply-queue";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/time-zone", () => ({ userTimeZone: async () => "Europe/Amsterdam" }));

const prisma = () => db.client!;
const now = new Date(2026, 8, 27, 12);

beforeEach(async () => {
  await resetDatabase(prisma());
  await seedBuiltIns(prisma());
  await seedDemo(prisma(), { now });
});
afterAll(() => prisma().$disconnect());

const units = [{ id: "summary", label: "Summary", text: "Designer." }];

describe("To apply (hunt)", () => {
  it("lists approved drafts that have documents, with what the session needs", async () => {
    const queue = await loadApplyQueue(now);
    // Ledgerly has its resume and letter; Brightline Transit has neither yet.
    expect(queue.ready).toHaveLength(1);
    expect(queue.unwritten).toBe(1);
    expect(queue.waiting).toEqual([]);
    expect(await countApplyQueue()).toBe(1);
    expect(queue.ready[0]).toMatchObject({
      company: "Ledgerly",
      role: "Senior Product Designer",
      deadline: "Apply by Thu 15 Oct · 18 days",
      deadlineSoon: false,
      hasResume: true,
      hasLetter: true,
      fit: { hit: 5, total: 7 },
      safety: { verdict: "clear" },
      employer: null,
      approvedOn: null,
      basics: { name: "Jane Doe" },
    });
    // The letter as a form's text box wants it: from the greeting to the name.
    expect(queue.ready[0].letter).toMatch(/^Dear Ledgerly team,\n\n/);
    expect(queue.ready[0].letter).toMatch(/Warm regards,\nJane Doe$/);
    // The PDFs by the names they download with; no email until one is written on the Email tab.
    expect(queue.ready[0].files).toEqual({ resume: "Jane Doe – Ledgerly – Resume.pdf", letter: "Jane Doe – Ledgerly – Cover letter.pdf" });
    expect(queue.ready[0].email).toBeNull();
  });

  it("brings the written email, to send from the session (hunt)", async () => {
    const id = (await loadApplyQueue(now)).ready[0].id;
    await prisma().document.create({
      data: { applicationId: id, kind: "EMAIL", units: [{ id: "to", label: "Recipient", text: "hr@ledgerly.example" }, { id: "subject", label: "Subject", text: "Senior Product Designer" }, { id: "body", label: "Message", text: "Hello." }] },
    });
    expect((await loadApplyQueue(now)).ready[0].email).toEqual({ to: "hr@ledgerly.example", subject: "Senior Product Designer", body: "Hello." });
  });

  it("brings what the session needs to type less: the day itself, the saved answers, and what was already sent there (hunt)", async () => {
    await prisma().answer.createMany({
      data: [
        { id: "s", question: "Salary expectation", answer: "EUR 80,000", sort: 0 },
        { id: "blank", question: "Right to work", answer: "", sort: 1 },
      ],
    });
    await prisma().application.create({ data: { id: "before", company: "Ledgerly BV", role: "Product Designer", status: "REJECTED", sentAt: new Date("2025-03-04T12:00:00Z") } });
    const queue = await loadApplyQueue(now);
    expect(queue.answers).toEqual([{ id: "s", question: "Salary expectation", answer: "EUR 80,000" }]);
    expect(queue.ready[0]).toMatchObject({ deadlineDay: "2026-10-15", before: [{ id: "before", role: "Product Designer", on: "4 Mar 2025" }] });

    await prisma().application.updateMany({ where: { id: { not: "before" } }, data: { deadline: null } });
    const without = await loadApplyQueue(now);
    expect(without.ready[0]).toMatchObject({ deadline: null, deadlineDay: null });
  });

  it("says how each posting asks for applications: the user's choice, a source's link, or the posting's own words (hunt)", async () => {
    const draft = { documents: { create: { kind: "RESUME" as const, units } }, postingUrl: "https://jobs.example/p/1" };
    await prisma().application.create({ data: { id: "mail", company: "Mail Co", postingText: "How to apply: send your CV to hr@mailco.rw.", ...draft } });
    await prisma().application.create({ data: { id: "portal", company: "Portal Co", postingText: "A role.", applyUrl: "https://portalco.example/apply/9", ...draft } });
    await prisma().application.create({ data: { id: "chosen", company: "Chosen Co", postingText: "Send your CV to hr@chosen.rw.", applyWay: "SITE", ...draft } });
    await prisma().application.create({ data: { id: "unclear", company: "Unclear Co", postingText: "A role.", ...draft } });
    const by = new Map((await loadApplyQueue(now)).ready.map((item) => [item.id, item.apply]));
    expect(by.get("mail")).toMatchObject({ way: "EMAIL", email: "hr@mailco.rw", said: false });
    expect(by.get("portal")).toMatchObject({ way: "SITE", url: "https://portalco.example/apply/9", said: true });
    expect(by.get("chosen")).toMatchObject({ way: "SITE", email: "", said: true });
    expect(by.get("unclear")).toMatchObject({ way: "UNKNOWN", url: "https://jobs.example/p/1" });
  });

  it("puts the soonest closing date first, then drafts without one, the newest first", async () => {
    await prisma().application.create({ data: { id: "soon", company: "Soon Co", role: "Designer", deadline: new Date(Date.UTC(2026, 8, 30)), documents: { create: { kind: "RESUME", units } } } });
    await prisma().application.create({ data: { id: "old", company: "Old Co", createdAt: new Date(2026, 8, 1), documents: { create: { kind: "COVER_LETTER", units: [{ id: "p1", label: "Paragraph", text: "Hello." }] } } } });
    await prisma().application.create({ data: { id: "new", company: "New Co", createdAt: new Date(2026, 8, 20), documents: { create: { kind: "RESUME", units } } } });
    const queue = await loadApplyQueue(now);
    expect(queue.ready.map((item) => item.company)).toEqual(["Soon Co", "Ledgerly", "New Co", "Old Co"]);
    expect(queue.ready[0]).toMatchObject({ deadline: "Apply by Wed 30 Sep · 3 days", deadlineSoon: true, hasResume: true, hasLetter: false, letter: "", fit: null, safety: null });
    expect(queue.ready[3]).toMatchObject({ deadline: null, hasResume: false, hasLetter: true });
    expect(await countApplyQueue()).toBe(4);
  });

  it("leaves out what was sent, archived or not approved yet, and lists the job agent's drafts apart", async () => {
    const document = { create: { kind: "RESUME" as const, units } };
    await prisma().application.create({ data: { id: "sent", company: "Sent Co", status: "SENT", sentAt: now, documents: document } });
    await prisma().application.create({ data: { id: "archived", company: "Archived Co", archivedAt: now, documents: document } });
    await prisma().application.create({
      data: { id: "agent", title: "Data clerk", company: "Quick Cash Ltd", awaitingReview: true, postingText: "Pay a registration fee of $50 before your interview to secure the job.", createdAt: new Date(2026, 8, 25), documents: document },
    });
    await prisma().agentCandidate.create({ data: { id: "cand", source: "JSEARCH", externalId: "x", dedupeKey: "x", status: "DRAFTED", applicationId: "agent" } });

    const queue = await loadApplyQueue(now);
    expect(queue.ready.map((item) => item.company)).toEqual(["Ledgerly"]);
    expect(queue.waiting).toEqual([{ candidateId: "cand", applicationId: "agent", company: "Quick Cash Ltd", role: "Data clerk", safety: expect.objectContaining({ verdict: "scam" }), draftedOn: "25 Sep" }]);

    // Approved: it joins the queue, with the day it was approved and its warning.
    await prisma().application.update({ where: { id: "agent" }, data: { awaitingReview: false } });
    await prisma().agentCandidate.update({ where: { id: "cand" }, data: { status: "APPROVED" } });
    await prisma().applicationEvent.create({ data: { applicationId: "agent", kind: "APPROVED", at: new Date(2026, 8, 26, 9) } });
    const after = await loadApplyQueue(now);
    expect(after.waiting).toEqual([]);
    expect(after.ready.find((item) => item.id === "agent")).toMatchObject({ approvedOn: "26 Sep", safety: { verdict: "scam" } });
  });

  it("doesn't show a look-up of the employer made with older rules", async () => {
    await prisma().employerCheck.create({ data: { companyKey: "ledgerly", findings: {}, checkedWith: "older-rules" } });
    expect((await loadApplyQueue(now)).ready[0].employer).toBeNull();
  });
});
