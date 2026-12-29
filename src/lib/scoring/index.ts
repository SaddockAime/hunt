import "server-only";

import { getAiProvider } from "@/lib/ai";
import { isAiConfigured } from "@/lib/ai/config";
import { loadTaskOptions } from "@/lib/ai/task-options";
import { scorePosting } from "@/lib/ai/tasks";
import { fitFromAnswers, type PostingFit } from "@/lib/fit";

import { basicAnswers, BASIC_SCORER_VERSION } from "./basic";
import { postingLines } from "./posting-lines";
import type { ScoringPosting, ScoringProfile } from "./questions";

export { loadScoringProfile } from "./profile";

// Scoring a posting against a profile: the AI model answers the engine's
// questions, or the basic match does while no AI provider is set up, and
// hunt adds the answers up with the weights and caps (factors.ts). Jobs'
// Score, New application's score and the job agent all come here.

/** Scores one posting against one profile; `scoredWith` is kept with the score (PostingScore). */
export type PostingScorer = (posting: ScoringPosting, profile: ScoringProfile, signal: AbortSignal) => Promise<{ data: PostingFit; scoredWith: string }>;

/** The scorer in effect, set up once for any number of postings. */
export async function loadPostingScorer(): Promise<PostingScorer> {
  if (!(await isAiConfigured())) return async (posting, profile) => ({ data: fitFromAnswers(basicAnswers(posting, profile)), scoredWith: BASIC_SCORER_VERSION });
  const [provider, options] = await Promise.all([getAiProvider(), loadTaskOptions()]);
  return async (posting, profile, signal) => {
    const { data, promptVersion } = await scorePosting(provider, { posting, lines: postingLines(posting.description), profile }, { ...options, signal });
    return { data: fitFromAnswers(data), scoredWith: promptVersion };
  };
}
