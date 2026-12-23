import { portalConfigSchema, type PortalConfig } from "./format";
import adzuna from "./built-in/adzuna.json";
import arbeitsagentur from "./built-in/arbeitsagentur.json";
import ashby from "./built-in/ashby.json";
import bamboohr from "./built-in/bamboohr.json";
import freehire from "./built-in/freehire.json";
import greenhouse from "./built-in/greenhouse.json";
import himalayas from "./built-in/himalayas.json";
import jsearch from "./built-in/jsearch.json";
import lever from "./built-in/lever.json";
import myjobmag from "./built-in/myjobmag.json";
import recruitee from "./built-in/recruitee.json";
import reliefweb from "./built-in/reliefweb.json";
import teamtailor from "./built-in/teamtailor.json";
import weworkremotely from "./built-in/weworkremotely.json";
import workable from "./built-in/workable.json";

// The portals that come with Dossier (E22-2, #388): JSearch, Adzuna, FreeHire
// and the Bundesagentur für Arbeit, as configs in the same format as any
// other portal, in the order Settings lists them. This is the snapshot a
// release bundles (`yarn portals-snapshot`); the public dossier-portals
// repository is their one source (E23-1, S4a), and newer versions reach
// installs through the catalog between releases. Their environment variables
// are mapped in code, in src/lib/job-search/config.ts, never in the configs.
//
// hunt adds ReliefWeb (NGO and UN jobs by country, strong in Rwanda and
// Africa), Himalayas (remote jobs open to the user's country), We Work
// Remotely and MyJobMag Kenya, and the company boards (Greenhouse, Lever,
// Ashby, Workable, Recruitee, Teamtailor and BambooHR) with a starting list of
// boards that hire in Rwanda and East Africa where hunt knows some. They aren't in the dossier-portals repository, so `yarn
// portals-snapshot` leaves them as they are. The catalog's own GREENHOUSE,
// LEVER, ASHBY and HIMALAYAS share their ids, so keep their versions equal
// to the catalog's until hunt means to differ from it (a newer catalog version
// replaces the bundled one).

export const BUILT_IN_PORTALS: readonly PortalConfig[] = [jsearch, adzuna, freehire, reliefweb, himalayas, weworkremotely, myjobmag, greenhouse, lever, ashby, workable, recruitee, teamtailor, bamboohr, arbeitsagentur].map((config) => portalConfigSchema.parse(config));

const BY_ID = new Map(BUILT_IN_PORTALS.map((config) => [config.id, config]));

/** A built-in portal's config, or undefined for any other id. */
export function builtInPortal(id: string): PortalConfig | undefined {
  return BY_ID.get(id);
}
