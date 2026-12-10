import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { STARTER_QUESTIONS } from "@/lib/answers";
import { loadAnswerFacts, loadAnswers, loadFilledAnswers } from "@/lib/answers-data";
import { createTestClient, resetDatabase } from "@/test/db";

import { addStarterAnswers, createAnswer, removeAnswer, restoreAnswer, saveAnswer } from "./answer-actions";

const db = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createTestClient> | undefined }));
vi.mock("@/lib/prisma", async () => {
  const { createTestClient } = await import("@/test/db");
  db.client = createTestClient();
  return { prisma: db.client };
});
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => ({ persistent: false, issuedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) }),
}));

const prisma = () => db.client!;

beforeEach(() => resetDatabase(prisma()));
afterAll(() => prisma().$disconnect());

/** Adds an answer and types into it. */
async function answer(question: string, text: string) {
  const created = await createAnswer({});
  if (!created.ok) throw new Error(created.error);
  await saveAnswer({ id: created.data.id, question, answer: text });
  return created.data.id;
}

describe("answers for forms (hunt)", () => {
  it("adds blank answers last, and keeps what's typed into them", async () => {
    const first = await answer("Salary expectation", "RWF 1,200,000 a month");
    const second = await answer("Notice period", "One month");
    expect(await loadAnswers()).toEqual([
      { id: first, question: "Salary expectation", answer: "RWF 1,200,000 a month" },
      { id: second, question: "Notice period", answer: "One month" },
    ]);
  });

  it("starts the list with the usual questions, once: those already there aren't added again", async () => {
    await answer("salary expectation", "RWF 1,200,000 a month");
    const added = await addStarterAnswers({});
    if (!added.ok) throw new Error(added.error);
    expect(added.data.map((entry) => entry.question)).toEqual(["salary expectation", ...STARTER_QUESTIONS.slice(1)]);
    expect(added.data.slice(1).every((entry) => entry.answer === "")).toBe(true);

    const again = await addStarterAnswers({});
    expect(again.ok && again.data).toHaveLength(STARTER_QUESTIONS.length);
    expect(await prisma().answer.count()).toBe(STARTER_QUESTIONS.length);
  });

  it("copies and sends only answers with both parts written, trimmed", async () => {
    await answer("  Salary expectation ", " RWF 1,200,000\na month ");
    await answer("Right to work", "   ");
    await answer("", "Yes");
    expect((await loadFilledAnswers()).map(({ question, answer }) => ({ question, answer }))).toEqual([{ question: "Salary expectation", answer: "RWF 1,200,000\na month" }]);
    // As the AI gets them, with what the candidate tells it: one line each.
    expect(await loadAnswerFacts()).toEqual(["Salary expectation: RWF 1,200,000 a month"]);
  });

  it("removes one at once, and Undo puts it back in its place", async () => {
    const first = await answer("Salary expectation", "RWF 1,200,000 a month");
    const second = await answer("Notice period", "One month");
    const third = await answer("Right to work", "Rwandan citizen");
    const removed = await removeAnswer({ id: second });
    if (!removed.ok) throw new Error(removed.error);
    expect((await loadAnswers()).map((entry) => entry.id)).toEqual([first, third]);

    const restored = await restoreAnswer({ id: second, question: "Notice period", answer: "One month", sort: removed.data.sort });
    expect(restored).toMatchObject({ ok: true, data: { id: second, question: "Notice period", answer: "One month" } });
    expect((await loadAnswers()).map((entry) => entry.id)).toEqual([first, second, third]);
    // Undo twice changes nothing.
    await restoreAnswer({ id: second, question: "Changed", answer: "Changed", sort: 0 });
    expect((await loadAnswers())[1]).toMatchObject({ question: "Notice period" });
    // One that's gone already answers without a place.
    expect(await removeAnswer({ id: "missing" })).toMatchObject({ ok: true, data: { sort: null } });
  });

  it("stops at thirty, and refuses anything too long", async () => {
    await prisma().answer.createMany({ data: Array.from({ length: 30 }, (_, index) => ({ question: `Question ${index}`, answer: "x", sort: index })) });
    expect(await createAnswer({})).toMatchObject({ ok: false, error: expect.stringContaining("30 answers already") });
    expect(await addStarterAnswers({})).toMatchObject({ ok: false });
    expect(await restoreAnswer({ id: "back", question: "q", answer: "a", sort: null })).toMatchObject({ ok: false });
    const { id } = await prisma().answer.findFirstOrThrow();
    expect(await saveAnswer({ id, question: "q".repeat(201), answer: "" })).toMatchObject({ ok: false });
    expect(await saveAnswer({ id, question: "", answer: "a".repeat(2001) })).toMatchObject({ ok: false });
  });
});
