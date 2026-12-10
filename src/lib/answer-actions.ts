"use server";

import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { MAX_ANSWER, MAX_ANSWERS, MAX_QUESTION, STARTER_QUESTIONS } from "@/lib/answers";
import { prisma } from "@/lib/prisma";
import { nextSort } from "@/lib/profile-entries";

// hunt: answers for forms (src/lib/answers.ts), on the Profile page. Added
// blank or from the usual questions, autosaved as typed, removed at once
// with Undo. Nothing here goes anywhere: they're copied by the user's own
// click, where they apply.

const id = z.string().min(1);
const question = z.string().max(MAX_QUESTION);
const answer = z.string().max(MAX_ANSWER);
const shown = { id: true, question: true, answer: true } as const;

async function checkRoom(adding = 1) {
  if ((await prisma.answer.count()) + adding > MAX_ANSWERS) {
    throw new ActionError(`That's ${MAX_ANSWERS} answers already. Remove one you no longer need first.`);
  }
}

/** A blank answer, last in the list. */
export const createAnswer = action(z.object({}), async () => {
  await checkRoom();
  return prisma.answer.create({ data: { sort: await nextSort(prisma.answer) }, select: shown });
});

/** The usual questions, each with a blank answer: those not in the list yet, whatever their case. Answers with the whole list. */
export const addStarterAnswers = action(z.object({}), async () => {
  const have = new Set((await prisma.answer.findMany({ select: { question: true } })).map((entry) => entry.question.trim().toLowerCase()));
  const missing = STARTER_QUESTIONS.filter((text) => !have.has(text.toLowerCase()));
  if (missing.length > 0) {
    await checkRoom(missing.length);
    const first = await nextSort(prisma.answer);
    await prisma.answer.createMany({ data: missing.map((text, index) => ({ question: text, sort: first + index })) });
  }
  return prisma.answer.findMany({ select: shown, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
});

export const saveAnswer = action(z.object({ id, question, answer }), async ({ id, question, answer }) => {
  await prisma.answer.updateMany({ where: { id }, data: { question, answer } });
  return null;
});

/** Answers with where it was, for Undo. */
export const removeAnswer = action(z.object({ id }), async ({ id }) => {
  const found = await prisma.answer.findUnique({ where: { id }, select: { sort: true } });
  await prisma.answer.deleteMany({ where: { id } });
  return { sort: found?.sort ?? null };
});

/** Undo: back with its id and words, in its old place when that's known. */
export const restoreAnswer = action(z.object({ id, question, answer, sort: z.number().int().nullable() }), async ({ id, question, answer, sort }) => {
  await checkRoom();
  return prisma.answer.upsert({
    where: { id },
    create: { id, question, answer, sort: sort ?? (await nextSort(prisma.answer)) },
    update: {},
    select: shown,
  });
});
