"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { action, ActionError } from "@/lib/action";

import { blockCompany, unblockCompany } from "./blocked";
import { checkEmployer, employerCheckFor } from "./employer";

// hunt: "Check this employer" and "Never show this company", from wherever a
// posting or an application is shown.

const employer = z.object({
  company: z.string().max(300),
  url: z.string().max(2_000),
  description: z.string().max(200_000),
});

/**
 * Looks the employer up: its own website and how old its web address is.
 * What was found in the last month is given again, unless `again` asks anew.
 */
export const checkEmployerNow = action(employer.extend({ again: z.boolean().default(false) }), async ({ again, ...input }) => {
  return again ? checkEmployer(input) : employerCheckFor(input);
});

/** Never show this company: its postings are dismissed, here and in what later searches find. */
export const neverShowCompany = action(z.object({ name: z.string().trim().min(1).max(300) }), async ({ name }, { toast }) => {
  const result = await blockCompany(name);
  if (!result) throw new ActionError("This posting names no company to block.");
  revalidatePath("/", "layout");
  toast(`You won't see ${name} again. Unblock it in Settings → Job sources.`);
  return result;
});

export const showCompanyAgain = action(z.object({ id: z.string().min(1).max(100) }), async ({ id }, { toast }) => {
  await unblockCompany(id);
  revalidatePath("/", "layout");
  toast("Unblocked. Its postings can show up again.");
});
