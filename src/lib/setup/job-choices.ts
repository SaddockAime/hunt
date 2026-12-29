import type { PortalView } from "@/lib/job-search/sources";

// Which job sources a new setup can switch on by itself.

/** The sources that list jobs in a country: those for that country, and those for every country. */
export function portalsFor<T extends { countries: readonly string[] | null }>(portals: readonly T[], country: string): T[] {
  return portals.filter((portal) => portal.countries === null || portal.countries.includes(country));
}

/**
 * Whether a source can start switched on: for any kind of job or for tech,
 * with nothing to fill in. One that reads companies' boards doesn't: the user
 * chooses to read those companies.
 */
export function startsTicked(portal: Pick<PortalView, "fields" | "kinds">): boolean {
  const needsSetup = portal.fields.some((field) => field.type === "list" || field.type === "secret" || (field.type === "text" && !field.value.trim()));
  return !needsSetup && (portal.kinds.includes("any") || portal.kinds.includes("tech"));
}
