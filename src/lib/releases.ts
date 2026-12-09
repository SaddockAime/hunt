// Where hunt's releases are published, for the update check and its notice
// (update-check.ts, the sidebar). Safe to use in the browser.
//
// Forking hunt? This is the one place that says whose project this is:
// point RELEASES_REPOSITORY at your fork, and set the links you want in the
// sidebar (null hides one).

export const RELEASES_REPOSITORY = "SaddockAime/hunt";
/** The repository's page, for credits and support (the sidebar). */
export const REPOSITORY_URL = `https://github.com/${RELEASES_REPOSITORY}`;
/** A page for donations (the sidebar); null shows no link. */
export const COFFEE_URL: string | null = null;
/** An invite to the project's community chat (the sidebar); null shows no link. */
export const DISCORD_URL: string | null = null;
/** How to update. */
export const UPGRADE_GUIDE_URL = `${REPOSITORY_URL}#updating`;
/** The project hunt is built on, credited in Settings → About. */
export const UPSTREAM_URL = "https://github.com/AienTech/dossier";

/** A published release: its version, without the "v", and its page on GitHub. */
export type Release = { version: string; url: string };

/** 1.10.0 is newer than 1.9.2; anything after "-" (a pre-release) is ignored. */
export function isNewer(candidate: string, current: string): boolean {
  const parts = (version: string) => version.replace(/^v/i, "").split("-")[0].split(".").map((part) => Number(part) || 0);
  const [a, b] = [parts(candidate), parts(current)];
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}
