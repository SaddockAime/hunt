import "server-only";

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

/** A source's version, for caches that must not outlive an update. */
export const portalVersion = (id: string): string => BUILT_IN_PORTALS.find((config) => config.id === id)?.version ?? "";
