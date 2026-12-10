// hunt: answers for forms. What application forms ask again and again
// (salary, notice period, right to work…), written once on the Profile page,
// shared by every profile, and copied with a click where the user applies.
// With AI, they also go to the tasks that write messages and answer a form's
// questions, so a draft says "from 1 March" instead of leaving a blank.
// They never go on a resume or a cover letter by themselves.

/** One saved answer: what the form asks, and what the user answers. */
export type AnswerItem = { id: string; question: string; answer: string };

/** What a new list starts with: the questions nearly every form asks. */
export const STARTER_QUESTIONS = [
  "Salary expectation",
  "Notice period or earliest start date",
  "Right to work",
  "Willing to relocate",
  "Why this kind of role",
] as const;

/** Plenty for one person, and still short enough for a prompt. */
export const MAX_ANSWERS = 30;
export const MAX_QUESTION = 200;
export const MAX_ANSWER = 2000;

/** The answers worth showing or sending: both parts written, trimmed. */
export function filledAnswers<T extends { question: string; answer: string }>(answers: readonly T[]): T[] {
  return answers.flatMap((entry) => {
    const [question, answer] = [entry.question.trim(), entry.answer.trim()];
    return question && answer ? [{ ...entry, question, answer }] : [];
  });
}
