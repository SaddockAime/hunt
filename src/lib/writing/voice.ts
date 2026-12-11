// hunt: "Your writing voice". A short sample of the user's own writing, such
// as a letter they wrote themselves, that the AI matches in rhythm and word
// choice, so what it drafts sounds like them. It goes to the AI provider with
// the writing tasks (PRIVACY.md); its facts are never used.

/** The longest sample kept: enough to show a voice, short enough for local models. */
export const MAX_WRITING_VOICE = 3_000;

/** The sample as the prompt gives it, or null without one. */
export function voiceForPrompt(sample: string | null | undefined): string | null {
  const text = sample?.trim().slice(0, MAX_WRITING_VOICE);
  return text
    ? `The candidate's own writing, below, shows how they write. Match its voice: its sentence length and rhythm, how formal it is, the kind of words it uses. Take no facts from it, and don't copy its sentences.\n<their-writing>\n${text}\n</their-writing>`
    : null;
}
