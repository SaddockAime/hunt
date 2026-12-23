import { z } from "zod";

/** hunt: what autopilot did on an employer's form (AutopilotSend.report), shown to the user. */
export const autopilotReportSchema = z.object({
  /** The job site, "Greenhouse". */
  site: z.string().catch(""),
  /** The questions it answered, by their labels. */
  filled: z.array(z.string()).catch([]),
  /** The required questions it couldn't answer. */
  missing: z.array(z.string()).catch([]),
  /** The filled-in window is kept for the user to finish, for a while. */
  kept: z.boolean().catch(false),
  /** The PDFs a sent email carried. */
  attachments: z.array(z.string()).catch([]),
  /** It may have gone out although hunt couldn't tell, so autopilot never tries it again. */
  maybeSent: z.boolean().catch(false),
});
export type AutopilotReport = z.infer<typeof autopilotReportSchema>;

export const EMPTY_REPORT: AutopilotReport = { site: "", filled: [], missing: [], kept: false, attachments: [], maybeSent: false };
