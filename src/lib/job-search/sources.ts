import { BUILT_IN_PORTALS } from "@/lib/portals/built-in";
import type { PortalConfig } from "@/lib/portals/format";

import type { JobSource, JSearchHost } from "./search";

/** What Settings → Job search may know about a source's key: never the key itself. */
export type JobKeyState = "none" | "set" | "unreadable";

/** A portal's field as Settings → Job search shows it: never a key, only whether there is one. */
export type PortalFieldView =
  | { name: string; label: string; type: "secret"; keyState: JobKeyState }
  | { name: string; label: string; type: "text"; value: string }
  | { name: string; label: string; type: "choice"; value: string; options: { value: string; label: string }[] }
  /** One entry a line, such as companies' job boards (E23, #238). */
  | { name: string; label: string; type: "list"; value: string; max: number; help: string | null };

/** A portal in Settings → Job search (E22-3): what it is, whether it's on, and its fields. */
export type PortalView = Pick<SourceInfo, "name" | "description" | "tag" | "keyUrl" | "quotaPeriod" | "countries" | "kinds"> & {
  id: JobSource;
  on: boolean;
  fields: PortalFieldView[];
};

/** What the Job sources section starts from: the sources. */
export type JobSearchSettingsView = {
  portals: PortalView[];
};

/** Where to get a JSearch key, by where it's from. */
export const JSEARCH_KEY_URLS: Record<JSearchHost, string> = {
  openwebninja: "https://www.openwebninja.com/api/jsearch",
  rapidapi: "https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch",
};

/** How Settings → Job search and the Find jobs screen describe each source (E14). */
export type SourceInfo = {
  name: string;
  /** What it covers, in a line. */
  description: string;
  /** Cost and reach at a glance. */
  tag: string;
  /** Where to get a key; null when none is needed. */
  keyUrl: string | null;
  /** When used-up searches come back: "this month", "today"; null when there's no quota. */
  quotaPeriod: string | null;
  /** Shown with its results, as the source's terms ask. */
  attribution: string | null;
  /**
   * Where the attribution links, when the terms ask for a link: the source's
   * site for the posting's country when its link is on one (`local`), else
   * `home`. Null for a plain-text attribution.
   */
  attributionLink: { home: string; local: RegExp } | null;
  /** The countries it lists jobs in (ISO codes); null for every country. */
  countries: readonly string[] | null;
  /** Whether it looks within a distance of the place; without, the place only puts postings there first. */
  radius: boolean;
  /** Whether it's only asked when a country is chosen. */
  needsCountry: boolean;
  /** The kinds of work it lists ("any", "tech", ...), for the setup guide (E22-9). */
  kinds: readonly string[];
};

/** "www.adzuna.*" as a pattern: the star is a top-level domain, with or without a second level ("de", "co.uk", "com.au"). */
function hostPattern(glob: string | undefined): RegExp {
  if (!glob) return /^$/;
  const escaped = glob.split("*").map((part) => part.replace(/[.]/g, "\\.")).join("[a-z]{2,3}(?:\\.[a-z]{2})?");
  return new RegExp(`^${escaped}$`);
}

function infoOf(config: PortalConfig): SourceInfo {
  return {
    name: config.name,
    description: config.description,
    tag: config.tag,
    keyUrl: config.keyUrl,
    quotaPeriod: config.quota?.period ?? null,
    attribution: config.credit?.text ?? null,
    attributionLink: config.credit?.link ? { home: config.credit.link, local: hostPattern(config.credit.localHosts) } : null,
    countries: config.countries,
    radius: config.radius,
    needsCountry: config.needsCountry,
    kinds: config.kinds,
  };
}

/** Each built-in source, as its config (src/lib/portals/built-in) describes it. */
export const SOURCE_INFO: Readonly<Record<string, SourceInfo>> = Object.fromEntries(BUILT_IN_PORTALS.map((config) => [config.id, infoOf(config)]));

/** Whether a stored source id is one hunt can still search. */
export const isJobSource = (id: string): id is JobSource => Object.hasOwn(SOURCE_INFO, id);

/** Every source hunt has, by id and name: the Portal filter's choices. */
export const knownPortals = (): { id: string; name: string }[] => Object.entries(SOURCE_INFO).map(([id, info]) => ({ id, name: info.name }));

/**
 * A source's info, for any stored id: a source that's no longer listed keeps
 * its id as its name, covers no country and has nothing else.
 */
export function sourceInfo(id: string): SourceInfo {
  if (id === PASTED_SOURCE) return { ...unlisted(id), name: "Pasted", description: "Pasted into New application and saved for later." };
  return Object.hasOwn(SOURCE_INFO, id) ? SOURCE_INFO[id] : unlisted(id);
}

const unlisted = (id: string): SourceInfo => ({ name: id, description: "", tag: "", keyUrl: null, quotaPeriod: null, attribution: null, attributionLink: null, countries: [], radius: false, needsCountry: false, kinds: [] });

/** The source of a posting pasted into New application and saved for later (E31-3, decided 17 November 2026): no portal searches it. */
export const PASTED_SOURCE = "PASTED";

/** "JSearch", "JSearch and Adzuna", "JSearch, Adzuna and FreeHire". */
export function portalNames(ids: readonly string[]): string {
  const names = ids.map((id) => sourceInfo(id).name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}

/** Whether a source lists jobs in a country ("de"); "" is anywhere, which only a source that lists every country can search. */
export function sourceCovers(source: JobSource, country: string): boolean {
  const { countries, needsCountry } = sourceInfo(source);
  if (!country) return countries === null && !needsCountry;
  return countries === null || countries.includes(country);
}

/** Where a posting's attribution links (www.adzuna.de for one of Adzuna's German postings); null when it's plain text. */
export function attributionHref(source: string, postingUrl: string): string | null {
  const link = sourceInfo(source).attributionLink;
  if (!link) return null;
  const host = URL.canParse(postingUrl) ? new URL(postingUrl) : null;
  return host?.protocol === "https:" && link.local.test(host.hostname) ? host.origin : link.home;
}
