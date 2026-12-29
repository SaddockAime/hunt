import { z } from "zod";

// The setup guide at /welcome: a CV, then what work and where, then the jobs.
// None of it needs an AI key.

export const SETUP_STEPS = ["start", "profile", "jobs"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/** The steps in the guide's rail; Start is the way in. */
export const SETUP_RAIL: readonly { step: Exclude<SetupStep, "start">; name: string }[] = [
  { step: "profile", name: "Your CV" },
  { step: "jobs", name: "The work you want" },
];

/** Where the guide was left, and whether it's finished or was left for good. Saved in Settings as `setupGuide`. */
export const setupGuideSchema = z.object({ step: z.enum(SETUP_STEPS), finished: z.boolean() });
export type SetupGuideState = z.infer<typeof setupGuideSchema>;

export const setupHref = (step: SetupStep) => `/welcome?step=${step}`;

/** The step in `?step=`, or where the guide was left, or the start. */
export function setupStepFromParam(value: string | string[] | undefined, saved: SetupGuideState | null): SetupStep {
  const asked = SETUP_STEPS.find((step) => step === value);
  if (asked) return asked;
  return saved && !saved.finished ? saved.step : "start";
}

/**
 * Whether the guide opens by itself: only on a fresh account, never opened
 * before, with no name in the profile and no applications. After that it's
 * opened from the dashboard.
 */
export function opensSetupGuide({ guide, name, applications }: { guide: SetupGuideState | null; name: string; applications: number }): boolean {
  return guide === null && !name.trim() && applications === 0;
}

/** Opened and neither finished nor left. */
export function setupInProgress(guide: SetupGuideState | null): boolean {
  return guide !== null && !guide.finished;
}
