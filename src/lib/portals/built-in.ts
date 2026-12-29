import { portalConfigSchema, type PortalConfig } from "./format";
import adzuna from "./built-in/adzuna.json";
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

// The job sources hunt has, each a config in one format (format.ts), in the
// order Settings lists them: the APIs, ReliefWeb (NGO and UN jobs, strong in
// Rwanda and Africa), the remote-work feeds, MyJobMag Kenya, and the company
// job boards, with a starting list of boards that hire in Rwanda and East
// Africa where hunt knows some.

export const BUILT_IN_PORTALS: readonly PortalConfig[] = [jsearch, adzuna, freehire, reliefweb, himalayas, weworkremotely, myjobmag, greenhouse, lever, ashby, workable, recruitee, teamtailor, bamboohr].map((config) => portalConfigSchema.parse(config));

const BY_ID = new Map(BUILT_IN_PORTALS.map((config) => [config.id, config]));

/** A built-in portal's config, or undefined for any other id. */
export function builtInPortal(id: string): PortalConfig | undefined {
  return BY_ID.get(id);
}
