import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { isAiConfigured } from "@/lib/ai/config";
import { daysBetween, formatDay, formatTime } from "@/lib/dates";
import { fitFromAnswers } from "@/lib/fit";
import { enabledPortals, loadJobSearchConfig } from "@/lib/job-search/config";
import { countryName } from "@/lib/job-search/countries";
import { askSource } from "@/lib/job-search/find";
import {
  EMPTY_QUERY,
  isJobSource,
  postingKey,
  searchQuerySchema,
  type FoundPosting,
  type PastSearchDay,
  type SearchPortal,
  type JobSource,
  type SearchProblem,
  type SearchQuery,
  type ShownPosting,
  type StoredSearch,
} from "@/lib/job-search/search";
import { sourceCovers, sourceInfo } from "@/lib/job-search/sources";
import { checkJobRoom, findUnfinishedJobs, startJob } from "@/lib/jobs/runner";
import { keepFound, portalsOf, postingsOfSearch, withStates } from "@/lib/library";
import { logServerError } from "@/lib/log";
import { saveScore } from "@/lib/posting-scores";
import { prisma } from "@/lib/prisma";
import { levelsProblem, listProfiles } from "@/lib/profiles";
import { loadScoringProfile } from "@/lib/scoring";
import { basicAnswers, BASIC_SCORER_VERSION } from "@/lib/scoring/basic";

// Searches kept until the user removes them (E14-10): what was asked, each
// portal's state and what to ask it next. A search asks every portal
// switched on that covers its country, four at a time, in the background
// (E22-4). What it found is in the library (E22-5), linked to it, so going
// back to it costs no searches from a portal's plan.

/** Portals asked at once; the rest wait their turn. */
const AT_ONCE = 4;

const queryOf = (value: Prisma.JsonValue): SearchQuery => searchQuerySchema.catch(EMPTY_QUERY).parse(value);

/** "today at 14:32", "yesterday at 09:05" or "on Thu 1 Oct at 18:20". */
function ranAtLabel(date: Date, timeZone?: string, now = new Date()): string {
  const days = daysBetween(date, now, timeZone);
  const day = days === 0 ? "today" : days === 1 ? "yesterday" : `on ${formatDay(date, timeZone, now)}`;
  return `${day} at ${formatTime(date, timeZone)}`;
}

/** The portal a search asked first: the one it shows as, and Show more's. */
const firstPortal = (search: { source: string | null; portals: Prisma.JsonValue }): SearchPortal | null => portalsOf(search.portals)[0] ?? null;

/**
 * Without AI a score costs nothing, so what a search finds is scored as it
 * comes, against each profile whose levels are chosen. A posting only the
 * start of which was sent waits for Score, which gets the rest.
 */
async function scoreWithoutAi(postings: readonly FoundPosting[]): Promise<void> {
  const whole = postings.filter((posting) => posting.complete);
  if (whole.length === 0 || (await isAiConfigured())) return;
  for (const { id } of await listProfiles()) {
    if (await levelsProblem(id)) continue;
    const profile = await loadScoringProfile(id);
    for (const posting of whole) await saveScore(posting, fitFromAnswers(basicAnswers(posting, profile)), BASIC_SCORER_VERSION, id);
  }
}

/**
 * Asks portals for a kept search, `AT_ONCE` at a time: each into the
 * library as it answers, its state saved as it changes. One that fails
 * never fails the rest; one out of searches is skipped, saying so. With
 * `more`, each is asked for its next page. Gives how many new postings it
 * found.
 */
export async function runPortals(
  searchId: string,
  which: readonly string[],
  { more = false, signal, onChange }: { more?: boolean; signal?: AbortSignal; onChange?: (portals: SearchPortal[]) => Promise<void> | void } = {},
): Promise<number> {
  const search = await prisma.postingSearch.findUnique({ where: { id: searchId } });
  if (!search) return 0;
  // The portals the user added, known before their ids are checked (E23-3).
  const query = queryOf(search.query);
  let portals = portalsOf(search.portals);
  let added = 0;
  // Saved one change at a time, in order, so no answer overwrites another.
  let saving: Promise<unknown> = Promise.resolve();
  const change = (id: string, patch: Partial<SearchPortal>) => {
    portals = portals.map((portal) => (portal.id === id ? { ...portal, ...patch } : portal));
    const snapshot = portals;
    const found = snapshot.reduce((sum, portal) => sum + portal.found, 0);
    saving = saving.then(async () => {
      await prisma.postingSearch.updateMany({ where: { id: searchId }, data: { portals: snapshot, found } });
      await onChange?.(snapshot);
    });
    return saving;
  };
  const queue = which.filter((id) => portals.some((portal) => portal.id === id) && isJobSource(id));
  const work = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      signal?.throwIfAborted();
      const before = portals.find((portal) => portal.id === id)!;
      const next = more ? before.next : null;
      if (more && !next) continue;
      await change(id, { status: "searching", message: null, problem: undefined });
      let answer: Awaited<ReturnType<typeof askSource>>;
      try {
        answer = await askSource(query, { source: id as JobSource, next });
      } catch (error) {
        // Anything unexpected fails this portal only, said plainly; the details go to the log.
        if (signal?.aborted) throw error;
        logServerError("portal search", error);
        answer = { ok: false, problem: "unavailable", message: "The portal couldn't be reached. Try again." };
      }
      if (!answer.ok) {
        // Out of searches is a skip, saying when they come back; anything else a failure, with Try again.
        await change(id, { status: answer.problem === "quota" ? "skipped" : "failed", message: answer.message, problem: answer.problem });
        continue;
      }
      const kept = new Set((await postingsOfSearch(searchId, { withRemoved: true })).map(postingKey));
      const fresh = answer.postings.filter((posting) => !kept.has(postingKey(posting)));
      await keepFound(searchId, id, fresh);
      await scoreWithoutAi(fresh).catch((error: unknown) => logServerError("basic score", error));
      added += fresh.length;
      await change(id, { status: "done", found: (more ? before.found : 0) + fresh.length, next: answer.next, message: answer.note ?? null });
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, work));
  await saving;
  return added;
}

/** Starts the background search of `portals` for a kept search; its job's id. */
async function startSearching(searchId: string, portals: readonly string[], more = false): Promise<string> {
  // Imported here: the job's module imports this one.
  const { portalSearchJob, searchJobKey } = await import("@/lib/jobs/portal-search");
  return startJob(portalSearchJob, { searchId, portals: [...portals], more }, { key: searchJobKey(searchId) });
}

/**
 * Runs a search on every portal switched on that covers its country, and
 * keeps it: at once it's there, its portals waiting, and they're asked in
 * the background. With `wait`, it returns once they've all answered.
 */
export async function runSearch(query: SearchQuery, { wait = false }: { wait?: boolean } = {}): Promise<{ ok: true; id: string } | SearchProblem> {
  const enabled = enabledPortals(await loadJobSearchConfig());
  if (enabled.length === 0) return { ok: false, problem: "off", message: "Job search isn't set up yet. Paste a job you found instead." };
  const skipped = (id: string) => `${sourceInfo(id).name} ${query.country ? `doesn't cover ${countryName(query.country)}` : "needs a country"}.`;
  const portals: SearchPortal[] = enabled.map((id) =>
    sourceCovers(id, query.country)
      ? { id, status: "waiting", found: 0, next: null, message: null }
      : { id, status: "skipped", found: 0, next: null, message: skipped(id) },
  );
  const asked = portals.filter((portal) => portal.status === "waiting").map((portal) => portal.id);
  if (asked.length === 0) {
    const message = query.country
      ? `hunt has no job site for ${countryName(query.country)} yet. Choose “Anywhere”, or paste a job you found.`
      : "Choose a country to search in.";
    return { ok: false, problem: "country", message };
  }
  if (!wait) await checkJobRoom("beside");
  const search = await prisma.postingSearch.create({ data: { query, portals, found: 0 }, select: { id: true } });
  if (wait) await runPortals(search.id, asked);
  else await startSearching(search.id, asked);
  return { ok: true, id: search.id };
}

/** A kept search with what it found, the latest one without an id; null when there's none. */
export async function loadSearch(id?: string, { timeZone, now = new Date() }: { timeZone?: string; now?: Date } = {}): Promise<StoredSearch | null> {
  const search = id
    ? await prisma.postingSearch.findUnique({ where: { id } })
    : await prisma.postingSearch.findFirst({ where: { agentSearchName: null }, orderBy: { createdAt: "desc" } });
  if (!search) return null;
  const portal = firstPortal(search);
  const source = portal?.id ?? search.source ?? "";
  const jobId = (await findUnfinishedJobs(`search:${search.id}`))[0]?.id ?? null;
  const portals = portalsOf(search.portals);
  return {
    id: search.id,
    source,
    query: queryOf(search.query),
    ranAt: ranAtLabel(search.createdAt, timeZone, now),
    postings: await withStates(await postingsOfSearch(search.id)),
    // A source that's no longer listed (#269) keeps what it found, without Show more.
    next: portal && isJobSource(source) ? portal.next : null,
    portals: jobId ? portals : portals.map(stopped),
    jobId,
  };
}

/**
 * "Show more": the next page from each of the search's portals that has
 * more, into the library. In the background, unless `wait`, which gives what
 * it added.
 */
export async function showMoreFor(id: string, { wait = false }: { wait?: boolean } = {}): Promise<{ ok: true; postings: ShownPosting[]; next: string | null } | SearchProblem> {
  const search = await prisma.postingSearch.findUnique({ where: { id } });
  if (!search) return { ok: false, problem: "changed", message: "That search is no longer kept. Search again." };
  const portals = portalsOf(search.portals).filter((portal) => portal.next && isJobSource(portal.id));
  if (portals.length === 0) return { ok: true, postings: [], next: null };
  const ids = portals.map((portal) => portal.id);
  if (!wait) {
    await startSearching(id, ids, true);
    return { ok: true, postings: [], next: null };
  }
  const before = new Set((await postingsOfSearch(id)).map(postingKey));
  await runPortals(id, ids, { more: true });
  const after = await postingsOfSearch(id);
  const left = portalsOf((await prisma.postingSearch.findUniqueOrThrow({ where: { id } })).portals);
  const failed = left.find((portal) => ids.includes(portal.id) && (portal.status === "failed" || portal.status === "skipped"));
  if (failed && after.length === before.size) return { ok: false, problem: failed.status === "skipped" ? "quota" : "unavailable", message: failed.message ?? "The portal didn't answer." };
  return { ok: true, postings: await withStates(after.filter((posting) => !before.has(postingKey(posting)))), next: left.find((portal) => portal.next)?.next ?? null };
}

/** A portal still waiting or searching without a job to do it (Dossier restarted meanwhile): it failed. */
function stopped(portal: SearchPortal): SearchPortal {
  return portal.status === "waiting" || portal.status === "searching" ? { ...portal, status: "failed", message: "hunt stopped before it answered. Try again." } : portal;
}

/** "Try again" on one portal that failed, or that a restart left waiting: asked again, in the background. */
export async function retryPortal(searchId: string, portal: string): Promise<boolean> {
  const search = await prisma.postingSearch.findUnique({ where: { id: searchId }, select: { portals: true } });
  const running = (await findUnfinishedJobs(`search:${searchId}`)).length > 0;
  const portals = search ? portalsOf(search.portals).map((entry) => (running ? entry : stopped(entry))) : [];
  if (!portals.some((entry) => entry.id === portal && entry.status === "failed") || !isJobSource(portal)) return false;
  await checkJobRoom("beside");
  await prisma.postingSearch.update({
    where: { id: searchId },
    data: { portals: portals.map((entry) => (entry.id === portal ? { ...entry, status: "waiting", message: null } : entry)) },
  });
  await startSearching(searchId, [portal]);
  return true;
}

/**
 * Every search the user ran, newest first, grouped by the day it ran in the
 * user's time zone: the "found by" list. The job agent's runs are one entry
 * there, "The job agent" (E22-8).
 */
export async function listSearches({ timeZone, now = new Date() }: { timeZone?: string; now?: Date } = {}): Promise<PastSearchDay[]> {
  const searches = await prisma.postingSearch.findMany({
    where: { agentSearchName: null },
    select: { id: true, source: true, portals: true, query: true, found: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const days: PastSearchDay[] = [];
  for (const search of searches) {
    const ago = daysBetween(search.createdAt, now, timeZone);
    const day = ago === 0 ? "Today" : ago === 1 ? "Yesterday" : formatDay(search.createdAt, timeZone, now);
    if (days.at(-1)?.day !== day) days.push({ day, searches: [] });
    const source = firstPortal(search)?.id ?? search.source ?? "";
    days.at(-1)!.searches.push({ id: search.id, source, query: queryOf(search.query), found: search.found, time: formatTime(search.createdAt, timeZone) });
  }
  return days;
}

export const countSearches = () => prisma.postingSearch.count({ where: { agentSearchName: null } });

/** Removes a kept search; what it found stays in the library. */
export async function removeSearch(id: string): Promise<void> {
  await prisma.postingSearch.deleteMany({ where: { id } });
}
