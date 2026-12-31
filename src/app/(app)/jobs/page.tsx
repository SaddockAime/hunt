import type { Metadata } from "next";

import { countAgentQueue } from "@/lib/agent/view";
import { verifySession } from "@/lib/auth/session";
import { listProfiles } from "@/lib/profiles";
import { enabledPortals, loadJobSearchConfig } from "@/lib/job-search/config";
import { COUNTRIES, countryCodeFor } from "@/lib/job-search/countries";
import { EMPTY_QUERY, foundSearchIds, latestRole, libraryFromParams, queryFromParams, searchQuerySchema } from "@/lib/job-search/search";
import { countLibrary, listLibrary } from "@/lib/library";
import { listSearches, loadSearch } from "@/lib/posting-searches";
import { prisma } from "@/lib/prisma";
import { loadSettings } from "@/lib/settings-data";
import { userTimeZone } from "@/lib/time-zone";

import { JobsScreen } from "./jobs-screen";

export const metadata: Metadata = { title: "Jobs" };

/**
 * Jobs (E14-6, E22-5): the search form and the positions library,
 * through the filters in the URL (tab, show, found, portal, age, score);
 * ?tab=archive is the Archive (E22-7). A search
 * lands on ?found=<id>, what it found. Links from before still work:
 * ?search=<id> is "found by", ?view=saved and ?view=dismissed those kinds. A
 * search written in the URL (?q=…) only fills in the form.
 */
export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  const params = await searchParams;
  const filters = libraryFromParams(params);
  const typed = queryFromParams(params);
  const [config, timeZone, counts, settings, profiles] = await Promise.all([
    loadJobSearchConfig(),
    userTimeZone(),
    countLibrary(filters),
    loadSettings(),
    listProfiles(),
  ]);
  const now = new Date();
  // "Found by the agent" is all its searches at once, not one to show (E22-8).
  // An agent run's several searches (E26-4) have no one search to show above the list.
  const ids = foundSearchIds(filters.found);
  const oneSearch = ids?.length === 1 ? ids[0] : null;
  const [library, searches, foundSearch] = await Promise.all([
    listLibrary(filters, { now }),
    listSearches({ timeZone, now }),
    oneSearch ? loadSearch(oneSearch, { timeZone, now }) : null,
  ]);
  return (
    <JobsScreen
      sources={enabledPortals(config)}
      profiles={profiles}
      // Named here: the browser's ICU can name a few countries differently from the server's.
      countries={COUNTRIES}
      query={typed ?? foundSearch?.query ?? (await latestQuery()) ?? (await profileCountry())}
      suggestion={latestRole(await prisma.experience.findMany({ select: { role: true, current: true, startYear: true, startMonth: true, endYear: true, endMonth: true } }))}
      filters={filters}
      library={library}
      searches={searches}
      foundSearch={foundSearch}
      missingSearch={Boolean(oneSearch) && !foundSearch}
      counts={counts}
      archiveDays={settings.archiveAfterDays}
      today={now.toISOString()}
      daily={{ on: settings.agentEnabled, drafts: await countAgentQueue() }}
      admin={(await verifySession()).admin}
    />
  );
}

/** What was searched last, for the form when no search is open. */
async function latestQuery() {
  const latest = await prisma.postingSearch.findFirst({ where: { agentSearchName: null }, orderBy: { createdAt: "desc" }, select: { query: true } });
  return latest ? searchQuerySchema.catch(EMPTY_QUERY).parse(latest.query) : null;
}

/** Before the first search: only the profile's country, so nothing else narrows it (hunt). */
async function profileCountry() {
  const field = await prisma.profileField.findFirst({ where: { key: "country" } });
  return { ...EMPTY_QUERY, country: countryCodeFor(field?.value ?? "") };
}
