import { portalConfigSchema, type PortalConfig } from "./format";
import adzuna from "./built-in/adzuna.json";
import arbeitsagentur from "./built-in/arbeitsagentur.json";
import freehire from "./built-in/freehire.json";
import jsearch from "./built-in/jsearch.json";
import reliefweb from "./built-in/reliefweb.json";
import weworkremotely from "./built-in/weworkremotely.json";

// The portals that come with Dossier (E22-2, #388): JSearch, Adzuna, FreeHire
// and the Bundesagentur für Arbeit, as configs in the same format as any
// other portal, in the order Settings lists them. This is the snapshot a
// release bundles (`yarn portals-snapshot`); the public dossier-portals
// repository is their one source (E23-1, S4a), and newer versions reach
// installs through the catalog between releases. Their environment variables
// are mapped in code, in src/lib/job-search/config.ts, never in the configs.
//
// hunt adds ReliefWeb (NGO and UN jobs by country, strong in Rwanda and
// Africa) and We Work Remotely. They aren't in the dossier-portals catalog,
// so `yarn portals-snapshot` leaves them as they are.

export const BUILT_IN_PORTALS: readonly PortalConfig[] = [jsearch, adzuna, freehire, reliefweb, weworkremotely, arbeitsagentur].map((config) => portalConfigSchema.parse(config));

const BY_ID = new Map(BUILT_IN_PORTALS.map((config) => [config.id, config]));

/** A built-in portal's config, or undefined for any other id. */
export function builtInPortal(id: string): PortalConfig | undefined {
  return BY_ID.get(id);
}
