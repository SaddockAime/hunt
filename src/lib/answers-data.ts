import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { filledAnswers, type AnswerItem } from "@/lib/answers";
import { prisma } from "@/lib/prisma";

/** hunt: the saved answers for forms, in the order set on the Profile page, blank ones too. */
export async function loadAnswers(db: PrismaClient | Prisma.TransactionClient = prisma): Promise<AnswerItem[]> {
  return db.answer.findMany({ select: { id: true, question: true, answer: true }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
}

/**
 * The saved answers as the AI gets them, with what the candidate tells it for
 * an application: "Salary expectation: …". Only for the tasks that write a
 * message or answer a question, never for a resume or a cover letter.
 */
export async function loadAnswerFacts(db: PrismaClient | Prisma.TransactionClient = prisma): Promise<string[]> {
  return filledAnswers(await loadAnswers(db)).map((entry) => `${entry.question}: ${entry.answer.replace(/\s+/g, " ")}`);
}

/** The ones with both a question and an answer: what's copied where the user applies, and what the AI gets. */
export async function loadFilledAnswers(db: PrismaClient | Prisma.TransactionClient = prisma): Promise<AnswerItem[]> {
  return filledAnswers(await loadAnswers(db));
}
