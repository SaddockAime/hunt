"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useSafeTransition } from "@/hooks/use-safe-transition";

import { SlidersHorizontal } from "lucide-react";

import { FilterChip, FilterChips, listingScreen, type ListingTab, ListingTabs } from "@/components/listing";
import { PageHeader } from "@/components/page-header";
import { toast, toastResult } from "@/components/toast";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { Country } from "@/lib/job-search/countries";
import {
  describeSearch,
  EMPTY_QUERY,
  EXPERIENCE_LEVELS,
  experienceRangeAskedFor,
  FOUND_BY_AGENT,
  LIBRARY_SHOWS,
  libraryHref,
  portalsLine,
  POSTED_WITHIN,
  searchHref,
  showsOneSearch,
  type JobSource,
  type LibraryFilters,
  type LibraryShow,
  type PastSearchDay,
  type SearchPortal,
  type SearchProblem as Problem,
  type SearchQuery,
  type ShownPosting,
  type StoredSearch,
} from "@/lib/job-search/search";
import { knownPortals, sourceInfo } from "@/lib/job-search/sources";
import { useJob } from "@/hooks/use-job";
import { COVERS, COVERS_LABELS } from "@/lib/posting-coverage";

import { markAllPostingsSeen, removeJobSearch, retryPortalSearch, runJobSearch, showMorePostings } from "./actions";
import { DailySearchCard, type DailySearchView } from "./daily-search-card";
import { LocalBoards } from "./local-boards";
import { PostingResults } from "./posting-results";
import { RemoteOnlyField, SearchFields } from "./search-fields";

export type JobsScreenProps = {
  /** The first portal switched on in Settings; null while none is (E22-3). */
  /** The portals switched on, in order: a search asks all of them. */
  sources: readonly JobSource[];
  /** Every country by name, named on the server. */
  countries: readonly Country[];
  /** What the form starts from: the search in the URL, else the last one, else the profile's. */
  query: SearchQuery;
  /** The library's filters (E22-5). */
  filters: LibraryFilters;
  /** The library through them: the first page, how many in all, and whether there are more. */
  library: { postings: ShownPosting[]; total: number; more: boolean };
  /** Every kept search, for "Found by". */
  searches: PastSearchDay[];
  /** The search "Found by" names, with what to ask for next; null for none. */
  foundSearch: StoredSearch | null;
  /** The URL names a search that's no longer kept. */
  missingSearch?: boolean;
  /** How many postings each kind of "Show" holds, and the Archive. */
  counts: { open: number; new: number; saved: number; applied: number; dismissed: number; archived: number };
  /** Days before an untouched posting moves to the Archive (E22-7). */
  archiveDays?: number;
  /** Now, from the server, so "3 days ago" reads the same on both sides. */
  today: string;
  /** The profiles, for Score and the Fits filter (E25-5). */
  profiles?: { id: string; name: string }[];
  /** hunt: the role on their profile, offered in an empty search box. */
  suggestion?: string;
  /** The daily search's switch. */
  daily?: DailySearchView;
  /** Whether this person sets the job sources. */
  admin?: boolean;
};

const SETTINGS_HREF = "/settings?section=jobs";

/**
 * Jobs (E14-6, E22-5): the search form, and the one list of every
 * posting the searches found, once, through its filters. A search lands on
 * the list filtered to what it found.
 */
export function JobsScreen({
  sources,
  countries,
  query,
  filters,
  library,
  searches,
  foundSearch,
  missingSearch = false,
  counts,
  archiveDays = 30,
  today,
  profiles = [],
  suggestion = "",
  daily = { on: false, drafts: 0 },
  admin = false,
}: JobsScreenProps) {
  const router = useRouter();
  const [pending, startTransition] = useSafeTransition();
  // A search that didn't work, with what was asked, for Try again.
  const [failed, setFailed] = useState<{ problem: Problem; query: SearchQuery; text?: string } | null>(null);

  // Each search is kept and gets its own history entry, so Back returns to it without asking the portal again.
  const run = (next: SearchQuery, text?: string) =>
    startTransition(async () => {
      const result = await runJobSearch({ query: next, ...(text === undefined ? {} : { text }) });
      if (!result.ok) return void toast(result.error);
      if (!result.data.ok) return void setFailed({ problem: result.data, query: next, text });
      setFailed(null);
      router.push(libraryHref({ found: result.data.id }), { scroll: false });
    });

  // The sites are still being asked for what the list will show.
  const searching = filters.tab === "positions" && (filters.show === "open" || filters.show === "new") && (pending || (foundSearch !== null && stillAsking(foundSearch)));
  const searched = foundSearch?.query;
  const filtered = isFiltered(filters);
  const radius = foundSearch ? sourceInfo(foundSearch.source).radius && foundSearch.query.radiusKm !== null : false;
  const empty = missingSearch
    ? "That search is no longer kept. Search again, or choose another under Found by."
    : filters.tab === "archive"
      ? counts.archived === 0 && !filtered
        ? `Nothing in the Archive. A posting you don't save, apply for or dismiss moves here ${archiveDays} days after a search last found it.`
        : "Take off a filter to see more of the Archive."
    : searched && foundSearch.postings.length === 0
      ? `Try a wider search${searched.keywords ? ` than “${searched.keywords}”` : ""}${searched.place ? (radius ? ` within ${searched.radiusKm} km of ${searched.place}` : ` in ${searched.place}`) : ""}: use fewer words, or take off a filter.`
    : filters.found === FOUND_BY_AGENT && filters.show === "open"
      ? "Nothing from the daily search here yet. What its runs find lands here, best first."
    // A tab can be empty only because of the filters, which its number counts through.
    : filtered
      ? "Take off a filter to see more postings."
    : filters.show === "saved"
      ? "Nothing saved yet. Save a posting to keep it here."
      : filters.show === "dismissed"
        ? "Nothing dismissed. Postings you dismiss never come back, from any search, and wait here."
        : filters.show === "new"
          ? "Nothing new. Every posting here has been opened."
          : counts.open === 0
            ? "Type what you're looking for above. Every posting a search finds lands here, once, so you can come back to it."
            : "Take off a filter to see more postings.";

  const asked = foundSearch?.query ?? query;
  const portals = foundSearch?.portals.filter((portal) => portal.status !== "skipped").length ?? 0;

  return (
    <div className={listingScreen}>
      <PageHeader
        title="Jobs"
        description={`Jobs hunt found for you, each listed once${profiles.length === 1 ? `, scored against ${profiles[0].name}` : ""}.`}
        actions={
          <>
            {admin && (
              <Link href={SETTINGS_HREF} className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
                <SlidersHorizontal size={14} aria-hidden="true" />
                Job sources
              </Link>
            )}
            <Link href="/new" className={buttonClassName("secondary", "sm")}>
              Paste a job
            </Link>
          </>
        }
      />
      <div className="flex flex-col gap-3 px-4 md:px-10 pb-4">
        {sources.length > 0 ? (
          <SearchForm sources={sources} countries={countries} query={query} suggestion={suggestion} pending={pending} admin={admin} onSearch={run} />
        ) : (
          <NoSource admin={admin} />
        )}
        {/* Announces each search's outcome; the list itself is replaced. */}
        <p role="status" className="sr-only">
          {searching || pending ? "Searching…" : failed ? failed.problem.message : foundSearch ? `${foundSearch.postings.length} postings found.` : ""}
        </p>
        {failed && <SearchProblem problem={failed.problem.problem} message={failed.problem.message} admin={admin} onRetry={() => run(failed.query, failed.text)} />}
        {foundSearch && (
          <FoundSearch
            search={foundSearch}
            admin={admin}
            note={`Searched ${foundSearch.ranAt}${admin && portals > 1 ? ` · ${portals} portals` : ""}${foundSearch.postings.length > 0 ? ` · ${foundSearch.postings.length} found` : ""}`}
            onAgain={() => !pending && run(foundSearch.query)}
          />
        )}
        <DailySearchCard view={daily} query={asked} />
        <LocalBoards country={asked.country} keywords={asked.keywords} />
      </div>
      <LibraryBar filters={filters} searches={searches} counts={counts} countries={countries} archiveDays={archiveDays} profiles={profiles} admin={admin} />
      <div className={cn("flex flex-1 flex-col motion-safe:transition-opacity lg:min-h-[360px]", pending && "opacity-60")} aria-busy={pending || undefined}>
        <PostingResults
          // New filters start the list over; a refresh (a portal answering, More, Mark all as seen) only updates it.
          key={libraryHref(filters)}
          postings={library.postings}
          total={library.total}
          more={library.more}
          filters={filters}
          empty={empty}
          searching={searching}
          today={today}
          profiles={profiles}
          home={query.country}
        />
      </div>
    </div>
  );
}

/** Whether anything narrows the list, besides the tab. */
const isFiltered = (filters: LibraryFilters) => Boolean(filters.found || filters.portal || filters.fits) || filters.age !== "any" || filters.covers !== "any";

/** The filters that are on, each with how to take it off. */
function activeFilters(query: SearchQuery, countries: readonly Country[]): { label: string; off: Partial<SearchQuery> }[] {
  const country = countries.find((entry) => entry.code === query.country)?.name ?? query.country.toUpperCase();
  const posted = POSTED_WITHIN.find((option) => option.value === query.postedWithin);
  const levels = (experienceRangeAskedFor(query) ?? []).map((value) => EXPERIENCE_LEVELS.find((option) => option.value === value)!.label);
  return [
    ...(query.country ? [{ label: country, off: { country: "", place: "" } }] : []),
    ...(query.place ? [{ label: query.place, off: { place: "" } }] : []),
    ...(query.remoteOnly ? [{ label: "Remote only", off: { remoteOnly: false } }] : []),
    ...(posted && posted.value !== "any" ? [{ label: posted.label, off: { postedWithin: "any" as const } }] : []),
    ...(levels.length > 0 ? [{ label: levels.length > 1 ? `${levels[0]} to ${levels.at(-1)}` : levels[0], off: { experience: undefined, experienceTo: undefined } }] : []),
  ];
}

/**
 * hunt: one box for what someone is looking for, in their own words. The
 * filters are there for whoever wants them, shown as chips while they're on.
 */
function SearchForm({
  sources,
  countries,
  query,
  suggestion,
  pending,
  admin,
  onSearch,
}: {
  sources: readonly JobSource[];
  countries: readonly Country[];
  query: SearchQuery;
  /** The role on their profile, offered while the box is empty. */
  suggestion: string;
  pending: boolean;
  admin: boolean;
  onSearch: (query: SearchQuery, text: string) => void;
}) {
  const [text, setText] = useState(query.keywords);
  const [filters, setFilters] = useState(query);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const panel = useId();
  // Back and forward change the URL's search; the form follows.
  const [shown, setShown] = useState(query);
  if (searchHref(query) !== searchHref(shown)) {
    setShown(query);
    setText(query.keywords);
    setFilters(query);
    setError(undefined);
  }

  const set = (patch: Partial<SearchQuery>) => setFilters((current) => ({ ...current, ...patch }));
  const active = activeFilters(filters, countries);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const nothing = !text.trim() && !filters.country && !filters.place && !filters.remoteOnly;
    setError(nothing ? "Type what you're looking for." : undefined);
    if (!nothing) onSearch({ ...filters, keywords: "", place: filters.place.trim() }, text.trim());
  };

  return (
    <form role="search" aria-label="Search postings" noValidate onSubmit={submit} className="flex max-w-[1100px] flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Input
          label="What job are you looking for?"
          className="min-w-0 flex-1"
          value={text}
          maxLength={400}
          placeholder="e.g. accountant in Kigali, remote customer service, driver"
          error={error}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" className="sm:mt-[26px]" aria-disabled={pending || undefined}>
          {pending ? "Searching…" : "Search"}
        </Button>
      </div>
      {suggestion && !text.trim() && (
        <button type="button" onClick={() => setText(suggestion)} className="self-start text-meta text-muted underline underline-offset-3 hover:text-ink">
          From your profile: {suggestion}
        </button>
      )}
      <div className="flex flex-wrap items-center gap-2 text-meta">
        <Button variant="text" size="sm" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
          <SlidersHorizontal size={14} aria-hidden="true" />
          Filters
        </Button>
        {active.map((filter) => (
          <button
            key={filter.label}
            type="button"
            aria-label={`Remove filter: ${filter.label}`}
            onClick={() => set(filter.off)}
            className="inline-flex items-center gap-1.5 rounded-full border border-line-control px-3 py-1 text-ink hover:border-line-strong"
          >
            {filter.label}
            <span aria-hidden="true" className="text-muted">
              ×
            </span>
          </button>
        ))}
        {active.length > 0 ? (
          <button type="button" onClick={() => setFilters(EMPTY_QUERY)} className="text-muted underline underline-offset-3 hover:text-ink">
            Clear all
          </button>
        ) : (
          <span className="text-muted">Anywhere, any time</span>
        )}
      </div>
      {open && (
        <div id={panel} className="grid grid-cols-1 items-start gap-x-4 gap-y-4 rounded-panel border border-line-card bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
          <SearchFields what={false} anywhere named={admin} value={filters} onChange={set} sources={sources} countries={countries} />
          <div className="sm:col-span-2 lg:col-span-5">
            <RemoteOnlyField named={admin} value={filters} onChange={set} sources={sources} />
          </div>
        </div>
      )}
    </form>
  );
}

/**
 * Where postings stand and what narrows them (E22-5, E32-3): underlined tabs
 * with counts (All open · New · Saved · Applied for · Dismissed · Archive),
 * then the filters as chips and the sort. Each change is a new URL, so Back
 * undoes it.
 */
function LibraryBar({
  filters,
  searches,
  counts,
  countries,
  archiveDays,
  profiles,
  admin,
}: {
  filters: LibraryFilters;
  searches: PastSearchDay[];
  counts: JobsScreenProps["counts"];
  countries: readonly Country[];
  archiveDays: number;
  profiles: { id: string; name: string }[];
  admin: boolean;
}) {
  const router = useRouter();
  const go = (change: Partial<LibraryFilters>) => router.push(libraryHref({ ...filters, ...change }), { scroll: false });
  const countOf: Record<LibraryShow, number> = { open: counts.open, new: counts.new, saved: counts.saved, applied: counts.applied, dismissed: counts.dismissed };
  const markAll = async () => {
    if (toastResult(await markAllPostingsSeen({ filters })).ok) router.refresh();
  };
  const countryName = (code: string) => countries.find((country) => country.code === code)?.name ?? code.toUpperCase();
  const tabs: ListingTab[] = [
    ...LIBRARY_SHOWS.map((option) => ({ key: option.value, label: option.value === "open" ? "All open" : option.label, count: countOf[option.value], href: libraryHref({ ...filters, tab: "positions", show: option.value }) })),
    // The Archive (E22-7, PL2): the sixth tab, with the same filters on what was left untouched.
    { key: "archive", label: "Archive", count: counts.archived, href: libraryHref({ ...filters, tab: "archive", show: "open" }) },
  ];
  const found = [
    { value: "", label: "any" },
    { value: FOUND_BY_AGENT, label: "the daily search" },
    // A link from an agent run's notification (E26-4): its searches together.
    ...(filters.found?.includes(",") ? [{ value: filters.found, label: "one of the agent's runs" }] : []),
    ...searches.flatMap((day) => day.searches.map((search) => ({ value: search.id, label: `${describeSearch(search.query, countryName(search.query.country), search.source)} · ${day.day} ${search.time}` }))),
  ];
  return (
    <div className="flex flex-col gap-2 border-b border-line px-4 md:px-10">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <ListingTabs label="Where they stand" current={filters.tab === "archive" ? "archive" : filters.show} tabs={tabs} />
        <div className="flex flex-wrap items-center gap-3 pb-2">
          <FilterChips>
            {/* A new search shown is sorted its own way again. */}
            <FilterChip label="Found by" value={filters.found ?? ""} options={found} onChange={(value) => go({ found: value || null, sort: undefined })} />
            {admin && <FilterChip label="Portal" value={filters.portal ?? ""} options={[{ value: "", label: "any" }, ...knownPortals().map((portal) => ({ value: portal.id, label: portal.name }))]} onChange={(value) => go({ portal: value || null })} />}
            <FilterChip label="Posted within" value={filters.age} options={POSTED_WITHIN.map((option) => ({ value: option.value, label: option.value === "any" ? "any time" : option.label.toLowerCase() }))} onChange={(value) => go({ age: value })} />
            {profiles.length > 1 && (
              <FilterChip label="Fits" value={filters.fits ?? ""} options={[{ value: "", label: "any profile" }, ...profiles.map((profile) => ({ value: profile.id, label: profile.name }))]} onChange={(value) => go({ fits: value || null })} />
            )}
            <FilterChip label="Covers" value={filters.covers} options={COVERS.map((value) => ({ value, label: value === "any" ? "any" : COVERS_LABELS[value].toLowerCase() }))} onChange={(value) => go({ covers: value })} />
          </FilterChips>
          <FilterChip
            label="Sort"
            value={filters.sort}
            options={[
              ...(showsOneSearch(filters.found) ? [{ value: "match" as const, label: "Best match" }] : []),
              { value: "fit", label: "Fits my profile" },
              { value: "new", label: "Newest" },
              { value: "closing", label: "Closing soonest" },
            ]}
            onChange={(value) => go({ sort: value })}
          />
          {isFiltered(filters) && (
            <button type="button" onClick={() => router.push(libraryHref({ tab: filters.tab, show: filters.show }), { scroll: false })} className="text-meta text-muted underline underline-offset-3 hover:text-ink">
              Clear filters
            </button>
          )}
        </div>
      </div>
      {(filters.tab === "archive" || (counts.new > 0 && filters.show !== "dismissed")) && (
        <p className="pb-2.5 text-meta text-muted">
          {filters.tab === "archive" ? (
            <>
              Postings you didn&apos;t save, apply for or dismiss move here {archiveDays} days after a search last found them. Nothing here is removed unless you remove it.{" "}
              <Link href={SETTINGS_HREF} className="underline underline-offset-2 hover:text-ink">
                Change the days
              </Link>
            </>
          ) : (
            <button type="button" onClick={() => void markAll()} className="underline underline-offset-3 hover:text-ink">
              Mark all as seen
            </button>
          )}
        </p>
      )}
    </div>
  );
}

const stillAsking = (search: StoredSearch) => search.portals.some((portal) => portal.status === "waiting" || portal.status === "searching");

/**
 * The search "Found by" names (E22-4): what it asked and when, its portals'
 * progress, and Search again, Show more and Remove. While portals are still
 * searching, each answer refreshes the page.
 */
function FoundSearch({ search, admin, note, onAgain }: { search: StoredSearch; admin: boolean; note: string; onAgain: () => void }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  // A burst of updates (a portal searching, then done, then the job done) is one refresh, after the last:
  // refreshes started together can land out of order, and an early one would show the search half-kept.
  const soon = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(soon.current), []);
  useJob(search.jobId, 0, () => {
    clearTimeout(soon.current);
    soon.current = setTimeout(() => router.refresh(), 250);
  });
  // And while the server still says it's searching, ask again every 2 seconds, so a refresh
  // that landed out of order is put right; it stops once every portal has answered.
  const searching = stillAsking(search);
  useEffect(() => {
    if (!searching) return;
    const timer = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(timer);
  }, [searching, router]);
  const withMore = search.portals.filter((portal) => portal.next);
  const more = async () => {
    if (loading) return;
    setLoading(true);
    const result = await showMorePostings({ searchId: search.id });
    setLoading(false);
    if (!result.ok) return void toast(result.error);
    if (!result.data.ok) return void toast(admin ? result.data.message : "Couldn't get more. Try again in a moment.");
    router.refresh();
  };
  const retry = async (portal: string) => {
    if (toastResult(await retryPortalSearch({ searchId: search.id, portal })).ok) router.refresh();
  };
  const failed = search.portals.filter((portal) => portal.status === "failed");
  const retryFailed = async () => {
    for (const portal of failed) await retry(portal.id);
  };
  const remove = async () => {
    if (toastResult(await removeJobSearch({ id: search.id })).ok) router.push(libraryHref({}), { scroll: false });
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-meta text-muted">
        <span>{note}</span>
        {!searching && (
          <button type="button" onClick={onAgain} className="underline underline-offset-3 hover:text-ink">
            Search again
          </button>
        )}
        {withMore.length > 0 && !searching && (
          <button type="button" onClick={() => void more()} aria-disabled={loading || undefined} className="underline underline-offset-3 hover:text-ink aria-disabled:text-faint">
            {loading ? "Asking for more…" : admin && withMore.length === 1 ? `More from ${sourceInfo(withMore[0].id).name}` : "Show more"}
          </button>
        )}
        <button type="button" onClick={() => void remove()} className="underline underline-offset-3 hover:text-ink">
          Remove this search
        </button>
      </p>
      {admin ? (
        search.portals.length > 1 || searching || search.portals.some((portal) => portal.status !== "done" || portal.message) ? <PortalsProgress portals={search.portals} onRetry={(id) => void retry(id)} /> : null
      ) : searching ? (
        <p role="status" className="text-meta text-ink">
          Still searching…
        </p>
      ) : (
        failed.length > 0 && (
          <p className="text-meta text-muted">
            Some job sites didn&apos;t answer.{" "}
            <button type="button" onClick={() => void retryFailed()} className="text-ink underline underline-offset-3">
              Try them again
            </button>
          </p>
        )
      )}
    </div>
  );
}

/** What a portal's status says, in words. */
function portalStatus(portal: SearchPortal): string {
  if (portal.status === "waiting") return "Waiting";
  if (portal.status === "searching") return "Searching…";
  if (portal.status === "done") return `${portal.found === 1 ? "1 posting" : `${portal.found} postings`}${portal.message ? ` · ${portal.message}` : ""}`;
  return portal.message ?? (portal.status === "failed" ? "Didn't answer." : "Skipped.");
}

/**
 * A search's progress (E22-4): the line and a bar, and each portal's status,
 * shown on hover, on keyboard focus, or on a tap, with Try again for one
 * that failed.
 */
function PortalsProgress({ portals, onRetry }: { portals: SearchPortal[]; onRetry: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const asked = portals.filter((portal) => portal.status !== "skipped");
  const finished = asked.filter((portal) => portal.status === "done" || portal.status === "failed").length;
  const share = asked.length === 0 ? 100 : Math.round((finished / asked.length) * 100);
  return (
    <div
      className="relative max-w-[560px]"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)} className="flex w-full flex-col gap-1.5 text-left">
        <span role="status" className="text-meta text-ink">
          {portalsLine(portals)}
        </span>
        <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-track">
          <span className="block h-full rounded-full bg-primary motion-safe:transition-[width]" style={{ width: `${share}%` }} />
        </span>
      </button>
      {open && (
        <ul id={listId} aria-label="Each portal" className="absolute top-full left-0 z-20 mt-2 flex w-full flex-col gap-2 rounded-card border border-line-card bg-card p-3 shadow-lg">
          {portals.map((portal) => (
            <li key={portal.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-meta">
              <span className="font-medium text-ink">{sourceInfo(portal.id).name}</span>
              <span className={cn("text-muted", portal.status === "failed" && "text-error")}>
                {portalStatus(portal)}
                {portal.status === "failed" && (
                  <>
                    {" "}
                    <button type="button" onClick={() => onRetry(portal.id)} className="text-ink underline underline-offset-3">
                      Try again <span className="sr-only">{sourceInfo(portal.id).name}</span>
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Before a portal is on: where to switch one on. The library still shows what earlier searches found. */
function NoSource({ admin }: { admin: boolean }) {
  return (
    <div className="mb-3 flex max-w-[640px] flex-col items-start gap-3 rounded-panel border border-line-card bg-card px-7 py-7">
      <h2 className="font-serif text-section">{admin ? "Choose where to search" : "Job search isn't set up yet"}</h2>
      <p className="text-sm text-muted">
        {admin
          ? "hunt searches the job sources you switch on, such as ReliefWeb, company job boards or JSearch. Until then, nothing is sent anywhere."
          : "Until it is, paste a job you found elsewhere, and hunt helps you apply for it."}
      </p>
      <Link href={admin ? SETTINGS_HREF : "/new"} className={buttonClassName("primary", "md", "mt-1 hover:text-on-primary")}>
        {admin ? "Set up job sources" : "Paste a job"}
      </Link>
    </div>
  );
}

/** What only whoever runs this copy can put right: the others are told it isn't working, not why. */
const SETUP_PROBLEMS: readonly Problem["problem"][] = ["no-key", "key", "changed", "off", "robots", "quota"];

/** A search that didn't work, and what to do about it. */
function SearchProblem({ problem, message, admin, onRetry }: { problem: Problem["problem"]; message: string; admin: boolean; onRetry: () => void }) {
  const setup = SETUP_PROBLEMS.includes(problem);
  const again = problem === "unavailable" || problem === "timeout" || problem === "rate-limited";
  const said = admin || problem === "country" ? message : setup ? "Job search isn't working right now. You can paste a job you found instead." : "The search didn't work. Try again in a moment.";
  return (
    <div role="alert" className="mb-3 flex max-w-[640px] flex-col items-start gap-3 rounded-panel border border-line-card bg-card px-7 py-6">
      <p className="text-sm">{said}</p>
      {again ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : admin && problem !== "quota" && (setup || problem === "country") ? (
        <Link href={SETTINGS_HREF} className={buttonClassName("secondary", "sm")}>
          Open Settings → Job search
        </Link>
      ) : !admin && setup ? (
        <Link href="/new" className={buttonClassName("secondary", "sm")}>
          Paste a job
        </Link>
      ) : null}
    </div>
  );
}
