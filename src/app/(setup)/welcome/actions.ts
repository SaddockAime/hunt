"use server";

import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { enabledPortals, jobSearchView, loadJobSearchConfig, savePortals } from "@/lib/job-search/config";
import { withSearchText } from "@/lib/job-search/free-text";
import { searchQuerySchema } from "@/lib/job-search/search";
import { runSearch } from "@/lib/posting-searches";
import { levelRangeSchema } from "@/lib/profile-levels";
import { firstProfileId, saveProfileLevels } from "@/lib/profiles";
import { saveSettings } from "@/lib/settings-data";
import { portalsFor, startsTicked } from "@/lib/setup/job-choices";
import { SETUP_STEPS } from "@/lib/setup-guide";

/** Remembers the step the guide is on; leaving the guide finishes it (E21). */
export const saveSetupGuide = action(z.object({ step: z.enum(SETUP_STEPS), finished: z.boolean() }), async (setupGuide) => {
  await saveSettings({ setupGuide });
  return null;
});

/** With no job source on yet, switches on the free ones that list jobs where the person looks. */
async function switchOnFreeSources(country: string): Promise<void> {
  const config = await loadJobSearchConfig();
  if (enabledPortals(config).length > 0) return;
  const free = portalsFor(jobSearchView(config).portals, country).filter((portal) => startsTicked(portal));
  if (free.length === 0) throw new ActionError("No free job source lists jobs there. Switch one on in Settings → Job search.");
  await savePortals(({ portals, keys }) => ({
    portals: { ...portals, ...Object.fromEntries(free.map((portal) => [portal.id, { ...(portals[portal.id] ?? { fields: {} }), on: true }])) },
    keys,
  }));
}

/** The guide's last step: keeps the levels for scoring, then searches for the work asked for and gives the search's id. */
export const startLooking = action(z.object({ query: searchQuerySchema, levels: levelRangeSchema }), async ({ query, levels }, { session, toast }) => {
  await saveProfileLevels(await firstProfileId(), levels);
  // "Accountant in Huye" typed in the box is read as the work and the place.
  const read = withSearchText(query, query.keywords);
  if (session.admin) await switchOnFreeSources(read.country);
  const search = await runSearch(read);
  await saveSettings({ setupGuide: { step: "jobs", finished: true } });
  // Nothing to search there: the guide ends all the same, on Jobs, where there's more to choose from.
  if (!search.ok) toast(search.message);
  return { id: search.ok ? search.id : null };
});
