// Where hunt's source and releases are published, for the links in the app.
// Safe to use in the browser.
//
// Forking hunt? This is the one place that says whose project this is:
// point RELEASES_REPOSITORY at your fork, and set the links you want in the
// sidebar (null hides one).

const RELEASES_REPOSITORY = "SaddockAime/hunt";
/** The repository's page, for credits and support (the sidebar). */
export const REPOSITORY_URL = `https://github.com/${RELEASES_REPOSITORY}`;
/** A page for donations (the sidebar); null shows no link. */
export const COFFEE_URL: string | null = null;
/** An invite to the project's community chat (the sidebar); null shows no link. */
export const DISCORD_URL: string | null = null;
/** The project hunt is built on, credited in Terms. */
export const UPSTREAM_URL = "https://github.com/AienTech/dossier";
