import "server-only";

import { alternatives } from "@/lib/job-search/words";

import { BUILT_IN_PORTALS } from "./built-in";
import { portalAdapter, type PortalAdapter } from "./engine";

// The engine's adapter for each source, made once.

const ADAPTERS = new Map(BUILT_IN_PORTALS.map((config) => [config.id, portalAdapter(config)]));

/** A source's adapter; throws for an unknown id, which callers check first (isJobSource). */
export function builtInAdapter(id: string): PortalAdapter {
  const adapter = ADAPTERS.get(id);
  if (!adapter) throw new Error(`No built-in portal ${id}.`);
  return adapter;
}

/** A source's adapter; undefined for an unknown id. */
export function adapterFor(id: string): PortalAdapter | undefined {
  return ADAPTERS.get(id);
}

/** The most kinds of work asked of a source one by one, since each costs a request of its quota. */
const MOST_ASKED = 3;

/**
 * What one search asks a source for, a request each. "accountant or cashier" is
 * asked one at a time of a source that searches for itself, which would
 * otherwise want both in one posting; a source hunt filters itself sends
 * everything at once, and takes them together (job-search/words.ts).
 */
export function asksFor(id: string, keywords: string): string[] {
  const filtersItself = BUILT_IN_PORTALS.some((config) => config.id === id && config.search.localFilter);
  const kinds = filtersItself ? [] : alternatives(keywords).slice(0, MOST_ASKED);
  return kinds.length > 1 ? kinds : [keywords];
}

/** A source's version, for caches that must not outlive an update. */
export const portalVersion = (id: string): string => BUILT_IN_PORTALS.find((config) => config.id === id)?.version ?? "";
