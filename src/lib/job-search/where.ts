import { countryCodeFor, countryName } from "./countries";

// Where a posting is, as Positions and the agent show it (hunt). Some
// portals put every country a remote job is open to in its place
// ("Afghanistan, Albania, Algeria, …"), which buries the rest of the row;
// others name the one country a "remote" job hires in ("Poland"), which a
// job seeker in Kigali can't take.

/** Past this many countries, a list reads as "Worldwide". */
const WORLDWIDE = 60;

/** The parts of a place: "Kigali, Rwanda; Remote" → ["Kigali", "Rwanda", "Remote"]. */
const parts = (place: string) =>
  place
    .split(/[,;|/]+/)
    .map((part) => part.trim())
    .filter(Boolean);

/** The countries a place names, as codes, in order and once each. */
export function countriesIn(place: string): string[] {
  return [...new Set(parts(place).map(countryCodeFor).filter(Boolean))];
}

/**
 * The place, short: a list of countries as "Worldwide" or "42 countries",
 * saying whether `home` (a country code) is among them; else as it was.
 */
export function shortPlace(place: string, home = ""): string {
  const all = parts(place);
  const countries = countriesIn(place);
  // Mostly countries, and more than a handful: a list, not a place.
  if (countries.length < 5 || countries.length < all.length * 0.8) return place;
  if (countries.length >= WORLDWIDE) return "Worldwide";
  const homeCode = home.toLowerCase();
  if (!homeCode) return `${countries.length} countries`;
  return countries.includes(homeCode) ? `${countries.length} countries, ${countryName(homeCode)} included` : `${countries.length} countries, not ${countryName(homeCode)}`;
}

/**
 * For a remote posting that names countries, none of them `home`: the one
 * it likely hires in ("Poland"). Null when it names none, names `home`, or
 * when there's no home to compare with.
 */
export function remoteElsewhere(posting: { place: string; remote: boolean | null }, home = ""): string | null {
  const homeCode = home.toLowerCase();
  if (!posting.remote || !homeCode) return null;
  const countries = countriesIn(posting.place);
  if (countries.length === 0 || countries.includes(homeCode) || countries.length >= 5) return null;
  return countries.map(countryName).join(", ");
}

/** "Kigali, Rwanda · Remote", or "Poland · Remote, maybe only from Poland" for one hiring elsewhere. */
export function whereLine(posting: { place: string; remote: boolean | null }, home = ""): string {
  const elsewhere = remoteElsewhere(posting, home);
  return [shortPlace(posting.place, home), posting.remote ? (elsewhere ? `Remote, maybe only from ${elsewhere}` : "Remote") : ""].filter(Boolean).join(" · ");
}
