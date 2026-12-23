# Developing hunt

Next.js 16 (App Router) + Prisma 7 + PostgreSQL 18, run with Docker Compose and Yarn 4. Nothing runs on the host: every command goes through the containers. For installing and running hunt, see the [README](README.md); for how it's secured, [SECURITY.md](SECURITY.md).

## Getting started

```bash
cp .env.example .env
docker compose build
docker/bin/yarn hash-password   # set DOSSIER_PASSWORD in .env to what it prints
# set DOSSIER_SECRET (openssl rand -base64 32) in .env
docker compose up
```

Open [http://localhost:3000](http://localhost:3000). Source is bind-mounted, so edits hot-reload.

hunt: the dev stack is the Compose project `hunt-dev`; `./hunt.sh` runs the production build as the separate project `hunt` (its own settings in `.env.hunt`, its own volumes), so both can run side by side. `DOSSIER_PASSWORD` may stay empty: the server then prints a one-time link to choose the password, and keeps its hash in `DOSSIER_DATA_DIR` (set it to `/app/data` in `.env` for the dev container, which `.gitignore` already covers).

`.env.example` documents every variable. The server refuses to start while `DOSSIER_PASSWORD` or `DOSSIER_SECRET` is missing, `DOSSIER_PASSWORD` isn't a password hash, or the secret is shorter than 32 characters, and logs which variable to fix.
Server code reads configuration from the validated `env` object instead of `process.env`:

```ts
import { env } from "@/lib/env";
```

Several Docker projects can run side by side on one computer, each with its own containers, volumes and ports: `hunt-dev` (this stack: `hunt-dev-app-1`, `hunt-dev-db-1`, and the throwaway containers the tests and `scripts/e2e.sh` start), `hunt` (`./hunt.sh`, which keeps your real data) and `hunt-lite` (`compose.lite.yml`). `hunt-dev-db-1` also holds the tests' databases (`dossier_test_w1`…, `dossier_e2e_1`…); they are made and dropped by the tests and are safe to delete. `docker/bin/yarn` runs a one-off container that removes itself. Work on hunt with the `hunt-dev` stack only; never point a test at the `hunt` stack. [docs/install.md](docs/install.md#running-it-day-to-day) has the day-to-day Docker commands.

On every start the `app` container runs `prisma generate`, `prisma migrate deploy`, then `next dev`.
Postgres is also exposed on `localhost:5432` for host tools, using `DATABASE_URL` from `.env`.

### Running without Docker, or with a different `.env`

hunt runs straight from the repository, without Docker, on Node 24 (Yarn comes with it, through `corepack`), against a PostgreSQL server of your own, or an SQLite file (`DATABASE_URL=file:/full/path/hunt.db`):

```bash
corepack yarn install && corepack yarn generate
# in .env: DATABASE_URL (a database made for hunt, not the one the tests use), DOSSIER_SECRET,
# and DOSSIER_DATA_DIR=./data-local (the password, the secret and the backups; /data-local is git-ignored)
corepack yarn prisma migrate deploy && corepack yarn prisma db seed
corepack yarn dev                  # http://localhost:3000; leave DOSSIER_PASSWORD empty to choose it with the setup code it prints
```

If Docker made `node_modules` or `.next` in the repository, they belong to root: `sudo chown -R $USER:$USER node_modules .next` once. Chromium, for the PDFs, comes with `corepack yarn playwright install --only-shell chromium`.

`.env` is read by both ways of running hunt, so each can keep its own settings. The Docker stack also reads `.env.docker` when it exists (`env_file` in `compose.yml`), and what's there wins over `.env` inside its containers. Put the Docker-only values there (`DOSSIER_DATA_DIR=/app/data`, the secret it already uses) and your own settings in `.env`; neither changes the other, and there is nothing to copy back and forth. Without a `.env.docker`, Docker reads `.env` as before. Both files are git-ignored. `POSTGRES_PORT` is read by Compose itself, so keep it in `.env`: it moves the Docker database to 5433, off the port of a PostgreSQL server on the computer.

## Yarn

Dependencies live in the container (a named `node_modules` volume), not on the host.
Run yarn through `docker/bin/yarn`, which uses the running `app` container or, if it's stopped, a one-off one:

```bash
docker/bin/yarn add <package>
docker/bin/yarn install   # after pulling changes to yarn.lock
docker/bin/yarn lint
```

## Database

Define models in `prisma/schema.prisma`, then create and apply a migration:

```bash
docker/bin/yarn prisma migrate dev --name <migration-name>
docker compose restart app
```

The restart regenerates the Prisma Client and picks it up; since Prisma 7, `migrate dev` no longer runs `prisma generate` on its own.

### Profiles

A user has one or more profiles (E24), each a resume of its own. `Profile` holds a profile's name, headline, summary and its own settings (`settings`, read by `src/lib/profile-settings.ts`: the Base resume's theme, sections and headings, language and Fit to one page, and the order of its entries), and every section table (`Skill`, `Experience`, `Project`, `Education`, `Certification`, `Publication`, `Reference`, `CustomSection`) has a `profileId`. The other basics (`ProfileField`), the languages and the facts about me are shared by every profile. A skill's name is unique in its profile. Each custom section says what it counts as (`countsAs`: Work experience, Education or Extra activities, the default); an entries section that counts as Work experience adds its dates to the years of experience (`experienceMonths()`), and volunteering never does.

There is always at least one profile: `firstProfileId()` in `src/lib/profiles.ts` makes one when there's none, and the first (lowest `sort`, then oldest) is the one used wherever none is chosen. `loadProfile(profileId)` and `loadProfileSettings(profileId)` read one profile, the first when the id is missing or gone. Profile and Base resume open the profile in `?profile=`, or else the one last opened (`openProfileId()`, setting `openProfileId`), with a switcher at the top (`profile-switcher.tsx`) to open another, make one (empty, a copy made by `copyProfile()`, or empty and then read from a resume file), rename or delete it; the last one can't be deleted. Their links keep `?profile=`, so another tab can't change which profile a page saves to, and their actions say which profile they add to, order or change (`useProfileId()`); changes to an entry go by its id. The Base resume prints and downloads with `?profile=` too (`printBasePath(fit, profileId)`). Each profile has the levels it's for (`levelFrom`, `levelTo`, over the search's steps, `src/lib/profile-levels.ts`), chosen by the user, in the New profile form for an empty one, or by Guess with AI (the `guess-levels` task) or the resume import's guess, which the user confirms. Until a profile has them, the Profile page asks for them and scoring against it waits (`levelsProblem()`: Score, New application's score, the score jobs and the job agent); nothing guesses a level while scoring. Each profile also says where it wants to work (`workplace`, `src/lib/profile-workplace.ts`): the ways of working it takes, how far from the shared address's city and which other places, remote for employers where, and moving. It's stored, starting at the defaults (on-site and hybrid within 50 km, remote in the country, not moving), and the Profile page asks the user to check it until they've opened it once (`workplaceSeenAt`). Database tests start with one empty profile, `TEST_PROFILE_ID` in `src/test/db.ts`, as a migrated database does.

Everything that reads the profile knows which one (E24-6). An application keeps the profile it was made from (`Application.profileId`, null once that profile is deleted; `applicationProfileId()` reads the first then): New application asks which one when there are several (the last one opened to start with), and the reading, match, documents, refining, regenerating, scoring the resume, emails and replies, sections added later and the frozen copy of a sent application all read that one. An agent search has a profile too (`AgentSearch.profileId`; deleting a profile moves its searches to the first of the others): a new search starts with its levels as the Level range (`experience` to `experienceTo` in `SearchQuery`, `experienceRangeAskedFor()`), the shared city and country, its radius and Remote only when that's the only way it works (`profileSearchDefaults()`), which the user can change. The agent scores each posting with the profile of the first search that found it, and waits only for profiles without levels; its drafts use the profile of the search that first found the candidate. The connector's `get_profile`, `save_application` and `draft_application` take a `profile` by name or id, the first when there's none (`profileNamed()`), and New application's hand-off to Claude names the chosen one. Its `update_application` (public #116) changes a Draft's resume, cover letter or match in place, as a version of its own, checked against the application's own profile. Startups are matched against every profile and keep the best (`Startup.profileId`), and the screen names it when there are several.

### SQLite

Dossier also runs on an SQLite file, when `DATABASE_URL` is one (`file:/data/dossier.db`), for a single container without a database server. `src/lib/database.ts` picks the client, and `prisma7.config.ts` the schema and migrations, from `DATABASE_URL`. The SQLite schema, `prisma/sqlite/schema.prisma`, is made from `prisma/schema.prisma`, which stays the only one to edit. After changing it, update the SQLite schema and make its migration too:

```bash
docker/bin/yarn sqlite-schema
docker/bin/yarn prisma migrate dev --name <migration-name>                                                   # PostgreSQL
docker compose exec -e DATABASE_URL=file:/app/data/dev.db app yarn prisma migrate dev --name <migration-name> # SQLite
```

`yarn generate` makes both clients (the container does it on start). The code uses the PostgreSQL client's types for both, so keep to what both databases do:

- No `skipDuplicates` (SQLite doesn't have it) and no `SELECT … FOR UPDATE`: lock a row with a write that changes nothing, `UPDATE "Application" SET id = id WHERE id = …`, which works in both.
- Inside `prisma.$transaction(async (tx) => …)`, query through `tx` only. SQLite has one connection, so a query through `prisma` waits until the transaction ends, and the transaction times out.
- SQLite sorts enums by name, PostgreSQL in the order they're declared.
- What Prisma doesn't manage is added to both migrations by hand: the built-in themes' delete trigger, and `COLLATE NOCASE` for the unique Skill and Language names (citext in PostgreSQL). SQLite's NOCASE only ignores the case of ASCII letters.
- SQLite can't change most columns in place, so for those Prisma's migration rebuilds the table: it creates `new_<Table>`, copies the rows, drops the old table and renames the new one. That drops the trigger (on Theme) and `COLLATE NOCASE` (on Skill and Language) too. When a migration rebuilds one of these tables, add them back by hand: `COLLATE NOCASE` in its `CREATE TABLE`, and the trigger after the rename, as in `prisma/sqlite/migrations/20261102120000_init/migration.sql`. The database tests on SQLite fail when one is missing.
- `yarn lint` refuses `skipDuplicates`, and a test checks that the SQLite migrations make exactly the SQLite schema.

To browse and edit rows in Prisma Studio, start it on demand (plain `docker compose up` leaves it off) and open [http://localhost:5555](http://localhost:5555):

```bash
docker compose up -d studio
docker compose stop studio   # when you're done
```

Query the database from server code with the shared client:

```ts
import { prisma } from "@/lib/prisma";
```

JSON columns (document units, the posting's extracted details, the match, chat edits) are validated with the zod schemas in `src/lib/application-data.ts`.
Change an application's status only through `setStatus` in `src/lib/status-actions.ts` (or `changeStatus()` in client code, which adds the Undo toast), so the funnel figures stay consistent.

### Seed data

Each start runs `prisma db seed`, which creates the six built-in themes, an empty profile and default settings. It never overwrites your profile or settings. To load the prototype's sample data (Jane Doe and nine applications):

```bash
docker/bin/yarn prisma db seed -- --demo           # refuses if you already have a profile or applications
docker/bin/yarn prisma db seed -- --demo --reset   # deletes your profile and applications first
```

## Mutations and private routes

Every mutation goes through one of two helpers. Both check the session first, keep unexpected errors out of responses (they're logged on the server without the data involved), and let `redirect()` and `notFound()` work as usual.

**Server Actions** are the default. Define them with `action(schema, handler)` in a `"use server"` file: the input is validated with zod, and the action returns `{ ok: true, data, toast? } | { ok: false, error, fieldErrors? }`, with messages written for the user.

```ts
// src/app/(app)/settings/actions.ts
"use server";

import { z } from "zod";

import { action, ActionError } from "@/lib/action";
import { prisma } from "@/lib/prisma";

export const renameTheme = action(
  z.object({ id: z.string(), name: z.string().trim().min(1, "Give the theme a name.") }),
  async ({ id, name }, { toast }) => {
    const theme = await prisma.theme.findUnique({ where: { id } });
    if (!theme) throw new ActionError("That theme no longer exists."); // shown to the user
    await prisma.theme.update({ where: { id }, data: { name } });
    toast(`Renamed to “${name}”.`);
    return { id, name };
  },
);
```

On the client, `toastResult()` from `@/components/toast` shows the action's `toast` or its error, and `toast("…")` shows any other message:

```tsx
const result = toastResult(await renameTheme({ id, name }));
```

Next.js already refuses Server Actions whose `Origin` doesn't match the host (or `X-Forwarded-Host` behind a proxy), so keep `experimental.serverActions.allowedOrigins` empty unless the proxy rewrites the host. Action bodies are limited to 1 MB, so large uploads such as imports go through a route handler.

**Route handlers** are for responses a Server Action can't give: files (PDFs, exports), uploads and progress streams. Wrap them in `route()`, which also refuses cross-origin requests (403) and signed-out ones (401), and marks responses `Cache-Control: private, no-store` unless the handler sets its own.

```ts
// src/app/api/pdf/[id]/route.ts
import { route } from "@/lib/route";

export const GET = route<RouteContext<"/api/pdf/[id]">>(async (request, { params }) => {
  const { id } = await params;
  const pdf = await renderPdf(id);
  return new Response(pdf, { headers: { "content-type": "application/pdf" } });
});
```

Both get the session from `getSession()` in `src/lib/auth/session.ts` (see [Sign-in](#sign-in)).

## Sign-in

Dossier has one user and no accounts: you sign in with the password that `DOSSIER_PASSWORD` is a hash of. The session is an encrypted token (JWE, keyed from `DOSSIER_SECRET`) in an HttpOnly, SameSite=Lax cookie, so nothing is stored on the server. It lasts until the browser closes, but at most 24 hours; with "Keep me signed in", 30 days.

The hash is argon2id with OWASP's settings (19 MiB, 2 passes, 1 lane) from Node's own `crypto.argon2`, made by `docker/bin/yarn hash-password` (`scripts/hash-password.ts`, which the image bundles as the `hash-password` command). Checking a password against it is in `src/lib/auth/password-hash.ts`, and `src/lib/env.ts` refuses anything that isn't a hash. It's written as `argon2id:m=19456,t=2,p=1:<salt>:<hash>` rather than the usual `$argon2id$v=19$…`, because Next.js and Docker Compose expand `$` in `.env` files, even inside quotes. The settings are part of each hash, so stronger ones can come later without breaking existing hashes.

Sign out from the sidebar ends the session in that browser. To sign out everywhere, set `DOSSIER_PASSWORD` to a new hash (even of the same password, since each has its own salt) or rotate `DOSSIER_SECRET` and restart: every session carries a fingerprint of the password and is encrypted with a key from the secret, so all existing sessions stop working. Rotating the secret also means API keys saved in Settings have to be entered again, since they're encrypted with it too.

In server code, `getSession()` returns the session or null, and `verifySession()` (for pages and layouts) sends the visitor to `/login` when there is none. `action()` and `route()` already check it.

Failed sign-ins are rate-limited in Postgres: after 5 failures within a minute from one IP, attempts are refused for 30 seconds, then 60, 120 and so on up to 15 minutes. The IP is the last `X-Forwarded-For` entry, which is the real client behind a reverse proxy but can be faked when the app is exposed directly, so 30 failures within 10 minutes from all IPs together also trigger the backoff. If you lock yourself out while developing, clear the counters with `docker compose exec db psql -U postgres -d dossier -c 'DELETE FROM "LoginThrottle"'`.

## AI provider

Dossier reads job postings and writes drafts with the model you choose in Settings → AI provider: a local model through Ollama or llama.cpp, LM Studio, any OpenAI-compatible server, Anthropic or Mistral. Until you save a choice there, the `DOSSIER_AI_*` variables decide (see `.env.example`). API keys are stored encrypted with a key derived from `DOSSIER_SECRET`, and never sent back to the browser.

A server that speaks OpenAI's API with a difference (an address people tend to get wrong, a header it requires, a field every request needs) doesn't need a provider of its own: give it an entry in `src/lib/ai/providers/servers.ts` and a case in `servers.test.ts`. DeepSeek, OpenRouter and OpenCode are there already.

Long AI tasks run as background jobs (`src/lib/jobs`): the page follows their named steps as they happen and picks them up again after a reload. A job's input and result hold personal data, so they don't last: a job that works on an application names it (`startJob(…, { applicationId })`) and is deleted with it, and finished jobs are deleted once they're older than **Keep task data for** in Settings → Your data (`src/lib/jobs/retention.ts`). Keep nothing in a job that has to outlast that; Undo on a toast and a page reattaching after a reload are fine. The prompts live in `src/lib/ai/tasks`; in strict mode ("Never invent experience", on by default) a fact guard flags names and numbers that aren't in the profile or the posting.

The Usage screen shows the tokens each task used, as the servers counted them. Every request names its task (`task`, one of `USAGE_TASKS` in `src/lib/usage.ts`, where a new task gets its label), and a provider passes each answer's counts to `call.used`, null where the server sends none. That includes answers it asks again and answers that end in an error, since those used tokens too. Nothing of the prompt or the answer is kept.

To try the AI features without a hosted provider, run a small model in Docker:

```bash
docker compose up -d ollama
docker compose exec ollama ollama pull qwen2.5:3b   # about 2 GB
```

Then pick Local model in Settings with the address `http://ollama:11434` (inside Docker, `localhost` is the app's own container). The Ollama image takes about 9 GB of disk, and a 3B model about 3 GB of memory while it runs; `docker compose stop ollama` when you're done.

The tests use a mock provider. To check the providers and prompts against real models, run the live tests, which are skipped otherwise:

```bash
docker compose exec -e AI_LIVE=ollama app yarn vitest run src/lib/ai/providers.live.test.ts src/lib/ai/tasks/tasks.live.test.ts
```

`AI_LIVE=mistral` checks Mistral instead, with the key saved in Settings → AI provider while Mistral is chosen there, or with `DOSSIER_AI_KEY` (and `DOSSIER_AI_MODEL`) passed with `-e`.

`AI_LIVE=anthropic` checks Anthropic in `providers.live.test.ts` the same way, with the key saved while Anthropic is chosen, or with `-e DOSSIER_AI_KEY=…` (and `DOSSIER_AI_MODEL`, by default `claude-haiku-4-5`). Besides the provider checks, it imports a profile from a short resume: the profile's schema is too large for the API's structured output, so it goes in the prompt instead (#230).

`AI_LIVE=lmstudio` checks LM Studio, with the model saved in Settings while LM Studio is chosen there, or with `-e DOSSIER_AI_MODEL=…` (and `DOSSIER_AI_URL`, by default `http://host.docker.internal:1234`). A model that isn't loaded gets loaded and stays loaded until you eject it.

## Job search

Positions (`/jobs`) searches every portal switched on in Settings → Job search that lists jobs in the search's country, four at a time, in the background. Until Settings is saved, `DOSSIER_JOBS_SOURCE` and the key variables decide (see `.env.example`). In the code, "job" already means a background task (`Job`, `src/lib/jobs`), so a job ad is a "posting", and job search lives in `src/lib/job-search` and `src/lib/portals`:

- `src/lib/job-search/search.ts` and `sources.ts`: the query and posting shapes every portal maps to, the library's filters, the URL format, and what each portal covers. Shared with the browser.
- `src/lib/job-search/config.ts`: which portals are on and their fields (setting `portals`), each portal's secrets encrypted on their own (`portalKeysEnc`), so a key only ever goes to its portal; the built-ins' `DOSSIER_*` variables are mapped here, since configs never name environment variables.
- `src/lib/posting-searches.ts`: a search, kept until the user removes it, with each portal's state (`PostingSearch.portals`); `runPortals` asks them, and the `portal-search` job runs it in the background. `src/lib/library.ts`: Positions, every posting once (`Posting`), which search found it on which portal (`PostingFind`), and its filters. `src/lib/dedupe.ts`: the same job from several portals, merged in layers (`Posting.mergedIntoId`). `src/lib/archive.ts`: untouched postings move to the Archive. The job agent's runs are searches too (`PostingSearch.agentSearchId`).

### Portal configs

Every portal is a config, read by one engine in `src/lib/portals` (E22): the four built-ins are `src/lib/portals/built-in/*.json`. A config is data, never code, and may only reach the hosts it lists:

- `format.ts` is the format, checked with zod, and written as `portal-config.schema.json` by `yarn portal-schema` for editors. A config says its id, name and the countries and kinds of work it covers; its fields (a key, a choice, a server, a list); how to search (the request, from templates such as `{keywords}` or `{fields.key}`, where the postings are in the answer and how each value maps to a posting); how to page (cursor, page, offset or none); and how to get a posting's whole text (none, its page, or a request).
- A portal that can't be searched is read whole and matched on the server (`search.localFilter`: every word of the search in the title or company, the place unless it's remote, Remote only, Posted within, and the country the posting can be done from, read by `src/lib/job-search/regions.ts` from lines such as "USA only" or "LATAM, Europe"). `search.keepMinutes` keeps such an answer and shares one download between searches, as a feed's terms ask. `search.each` asks once for each entry of a list field, such as the companies' boards on Greenhouse, Lever and Ashby (`{each}` in its templates, a few at a time); a board that can't be read is skipped and named in the search's progress (`SearchPage.note`), and Test connection names it. `maxMegabytes` raises the 5 MB answer limit for a whole board.
- `engine.ts` turns a config, its fields and a search into requests and postings, follows redirects only to its hosts, and gives a `PortalAdapter` with `search`, `details` and `test`. `template.ts`, `values.ts`, `xml.ts` and `jobposting.ts` read templates, JSON values, feeds and schema.org JobPosting pages.

The catalog's configs, the built-ins included, are written and reviewed in the public [dossier-portals](https://github.com/AienTech/dossier-portals) repository (CC0), whose CONTRIBUTING.md has the catalog's rules. It's the built-ins' one source: before a release, `docker/bin/yarn portals-snapshot` copies their current configs into `src/lib/portals/built-in/`, checked against the format, for the release to bundle.

A portal the user adds (Settings → Job search → Add portal, E23-3) is kept as a pinned copy in `InstalledPortal` (`src/lib/portals/installed.ts`), shown first with every host it reaches, and read again at start, on every page (the layouts pass the plain facts to the browser through `PortalRegistry`) and whenever the job search config is read. Its ids are known to `isJobSource` and `sourceInfo` like the built-ins'; a built-in's id can't be taken. Its requests go through a connection that refuses private addresses (the posting fetcher's `guardedLookup`), unless a host is one the user or the tests named. To try your own config in the app, add it from a file there.

The catalog (E23) is read from the project's backend, `GET /v1/portals` (dossier-admin's `docs/api-v1.md`; its JSON Schema is copied in `src/lib/announcements/api-v1.schema.json`), by `src/lib/portals/catalog.ts`: anonymously, with an ETag, at most once a day after a page loads, and when Browse portals or the setup guide's Job search step opens (at most once a minute). The last answer is kept in `PortalCatalog`; an entry whose config this Dossier can't read is left out. Settings → Job search → Browse portals adds a reviewed portal with the same host preview as Add portal; a config added from a file or a link that's exactly a catalog entry counts as reviewed. `src/lib/portals/updates.ts` compares an installed portal, or a built-in, with the catalog's version: Update installs it, after the user approves any new host. A built-in's update is an `InstalledPortal` row with the built-in's id, used while it's newer than the bundled config. A portal the catalog withdraws is paused (`enabledPortals` and `credentialsFor` leave it out) until the user removes it or keeps it (setting `portalWithdrawalsKept`). The end-to-end tests' fake backend serves a catalog a spec sets (`fakeCatalog` in `e2e/support.ts`).

To try a config, copy the built-in closest to it (FreeHire for one without a key, Adzuna for one with), change it, and check it against the format and saved answers in a test, as `src/lib/portals/engine.test.ts` does with `src/lib/portals/samples.test-data.ts`. Check first that the portal's terms allow this use and what credit they ask for, as was done for Adzuna and the Bundesagentur für Arbeit (#223).

### Tests

The tests use saved answers in each portal's shape (`src/test/job-search-fixtures.ts`). The live test checks the real services, and is skipped unless `JOBS_LIVE` names portals by id, in any case. It uses the fields and key saved in Settings → Job search, or the built-ins' variables in `.env`, and saves nothing. A portal with a plan spends a search, the next page, a posting's details and the connection test:

```bash
docker compose exec -e JOBS_LIVE=freehire app yarn vitest run src/lib/portals/live.test.ts
docker compose exec -e JOBS_LIVE=jsearch,adzuna app yarn vitest run src/lib/portals/live.test.ts
```

With the app container stopped, `docker compose run --rm -T -e JOBS_LIVE=… app yarn vitest run src/lib/portals/live.test.ts` does the same.

## Scoring

Score in Positions, New application's score and the job agent go through one scoring engine (E25, `src/lib/scoring`). A scoring model judges six factors about one posting and one profile; Dossier adds the answers up. Nothing is judged in code: code only prepares inputs (the posting's lines, the years of paid work) and weighs the answers.

- **The questions** (`questions.ts`) are typed, the same for every model: for each line `posting-lines.ts` finds, a Choice (must-have, nice-to-have, or not a requirement) and a yes-or-no (does the profile show it); a Score each for work experience, extra activities and education, on levels whose meaning is written out; a Choice each for seniority (far below, below, fits, above, far above the profile's levels) and location (fits, a stretch, can't); and whether the posting is too thin to judge. `scoringState()` gives the model the profile grouped by the factor that reads it: paid roles and Work experience custom sections, extra activities (projects, volunteering, certifications, publications, Extra activities sections), education and Education sections, the levels and years, where the profile wants to work. Items kept off resumes count; names, contact details, references and links are never sent.
- **Adding up** (`factors.ts`, client-safe): weights 35 requirements, 25 work, 15 seniority, 10 location, 10 education, 5 extra, over the factors that could be judged (Requirements drops out when the posting lists none). A must-have counts three times a nice-to-have. Caps: one must-have missing 69, two or more 49, a seniority gap of two steps either way 69, a location the profile can't take 49, a thin posting 60; the lowest that holds wins, and the breakdown names it only when it lowered the score. `fitFromAnswers()` in `src/lib/fit.ts` gives the score, the breakdown (`PostingScore.breakdown`) and the breakdown as plain reasons and red flags for stores that keep lines (the agent's drafts). `FitDetails` shows one line per factor, requirements first, and the cap. Scores from before the engine have no breakdown and say so (`isOlderScore()`).
- **The scoring models** are one list: their names, keys, privacy notes and Usage rows in `scorers.ts` (client-safe), how each scores, why it can't and its connection test in `models.ts`, keys in `config.ts` (each encrypted for it only, never exported, kept on import: `SCORER_KEY_SETTINGS`). Adding one is an entry in both. The AI model answers the questions as JSON with a reason per factor (`score-posting@3`); decision models answer them as typed questions and each factor's line says what its level means (`answersFromTyped()`). Jev (`jev.ts`, TypeSafe's System One, through `typesafe.ts`, which retries 429 and 529) is one. Until a choice is saved, `DOSSIER_SCORER` and the models' key variables decide; with neither, the AI model scores, or the **basic match** (`basic.ts`, `hunt-basic@1`) while no AI provider is set up. The basic match answers the six factors in code from shared words, skills (with `demand-count.ts`'s synonyms), years, degrees and places: free, private, and rougher than a model. Scoring needs the profile's levels: `loadScoringProfile()` fails while they aren't chosen.

A posting keeps a score for each profile it was scored against (E25-5: `PostingScore` is keyed by source, external id and profile; deleting a profile deletes its scores). `postingStates()` gives each posting its scores in the profiles' order and the best of them (`bestFit()`), named by profile only when there are several. Positions' Score asks which profile when there are several, or all of them (`scorePostingJob` skips those without levels), the card shows the best with its profile, and the library's Fits filter (`fits` in the URL) makes the Score filter and the order go by one profile's score. An agent search scores against its profile, or every profile with `allProfiles` (the cap counts postings; the candidate keeps the best score, and its draft uses the profile that scored best). New application from a posting starts on the profile that scored it best.

How you match comes from the engine too (E25-7): reading a posting (`readPostingJob`) has the AI model pick out its details, then scores it against the chosen profile, and the score's requirements are the match (`matchFromRequirements()`: covered with what covers it, or a gap, a must-have or a nice-to-have, and the skill "+ Add to profile" adds, which only the AI model names). A Positions posting already scored against that profile reuses its answers (`scored` in the job's input), and one scored now keeps its score there. Matches from before keep their covered, partly covered and gap rows. `match-requirements` is gone; its Usage row stays for the requests it made.

Two more scoring models are on the list (E25-3, E25-4). **OpenAI Decisions** (`decisions.ts`, adapted from MichaelDanCurtis's experimental adapter, public issue 105) asks `POST /v1/decisions` with `gpt-6-luna`: the engine's Nouls become predicates, Choices choices and Scores scores, the profile goes as `input_json`, and its answers are checked before the engine reads them (a refusal, a missing or second answer, an unknown choice or a score out of range fails). **OpenRouter** scores with `score-posting@3` through an OpenAI-compatible provider at openrouter.ai with its own key and model (`openrouterScoringModel`, `openai/gpt-6-luna` by default); the servers registry asks it for `data_collection: "deny"`, and its tokens go on their own Usage row. Their keys are saved in Settings only (`decisionsKeyEnc`, `openrouterScoringKeyEnc`, each encrypted for its model); `DOSSIER_SCORER` takes `openai-decisions` and `openrouter`. Their live tests score two postings against the demo profile with the keys saved in Settings, and spend a little on those accounts:

```bash
docker compose exec -e SCORING_LIVE=openai-decisions app yarn vitest run src/lib/scoring/models.live.test.ts
docker compose exec -e SCORING_LIVE=openrouter app yarn vitest run src/lib/scoring/models.live.test.ts
```

The live test asks the real Jev with the key saved in Settings → Scoring, or `DOSSIER_TYPESAFE_KEY`, and spends tokens on that account. It scores two postings against the demo profile, one it fits and one it doesn't:

```bash
docker compose exec -e JEV_LIVE=check app yarn vitest run src/lib/scoring/jev.live.test.ts
```

## Your data

Settings → Your data exports everything (profile, custom themes, settings, applications with their history, documents, chat and notes, and Positions with its searches) as one JSON file, and imports such a file to restore it. An import replaces all data in one transaction, after writing a backup of the current data to `DOSSIER_DATA_DIR/backups` (default `/data`; `./data` in development, which git ignores). "Download all PDFs" zips every tailored document there too, in `downloads`, and removes the zip once it's downloaded.

With "Nightly backups" on (the default), the app writes the same export to `backups` every night at 03:00 server time and deletes backups older than `DOSSIER_BACKUP_RETENTION_DAYS` (14 by default). The timer runs inside the app process, so run a single instance of the app. These are the app's own backups: back up the PostgreSQL database itself too, the way your host does it (for example `pg_dump` on a schedule), or the SQLite file: stop the app and copy the file.

### Import size limit

Import files are capped at 10 MB, roughly 500 applications. The limit comes from Next.js, which buffers request bodies up to [`experimental.proxyClientMaxBodySize`](https://nextjs.org/docs/app/api-reference/config/next-config-js/proxyClientMaxBodySize) (10 MB by default) because `src/proxy.ts` runs on every request; larger bodies are cut off, so the app refuses them up front. To accept bigger files, raise that option in `next.config.ts` and `IMPORT_MAX_BYTES` in `src/lib/import-limits.ts`. Behind a reverse proxy, its own limit applies as well: with nginx, raise `client_max_body_size` (see [Troubleshooting](https://github.com/AienTech/dossier/wiki/Troubleshooting) in the wiki).

## Job agent

The job agent (`src/lib/agent`, the `/agent` screen and Settings → Job agent) runs up to three named recurring searches on one shared daily schedule, scores what's new and can prepare drafts. Disabled searches count toward the three-search storage cap but consume no source requests:

- **`agent-scan`** (`run.ts`, defined in `jobs.ts` with the key `agent`): one batch, protected by a PostgreSQL session advisory lock (on SQLite, one process on one file, a lock held in the process; `scan-lock.ts`). The other agent locks are transaction advisory locks through `lockForTransaction()` (`src/lib/db-lock.ts`), which does nothing on SQLite, where transactions already run one at a time. It snapshots all enabled searches and the portals switched on, and runs each search in saved order as a search of its own (`PostingSearch.agentSearchId`, with the search's name then): `runPortals()` asks every portal that covers its country for its first page, four at a time, never the Bundesagentur für Arbeit, and what they find lands in Positions, "Found by the agent". One portal's failure doesn't stop the rest. It drops what Positions has saved, dismissed, applied for or archived and what the agent has seen (`newPostings()`, by source and id or by `agentDedupeKey()`, a hash of the link without tracking parameters, else of company, title and place); a posting scored before keeps its score without asking the AI. Unique new postings are scored round-robin across searches, newest first within each, with one shared score cap and automatic-draft cap, not one cap per search.
  Scoring uses the provider chosen in Settings → Scoring (`src/lib/scoring`, see [Scoring](#scoring)).
- **`agent-draft`** (`draft.ts`, keyed `agent-candidate:<id>`): one draft. The candidate is claimed (SCORED → DRAFTING → DRAFTED) so nothing makes two, and the documents are written by `createApplicationFromDocuments()` in `src/lib/application-create.ts`, which New application uses too. The draft is `origin: AGENT` with `awaitingReview` set, which keeps it off Applications, the board, the dashboard, the inbox and Positions until Approve. Positions has Prepare draft on a posting the agent scored, and the Agent screen keeps the drafts to review.
- **Limits** (`runs.ts`): the durable `agentRuns` ledger counts source requests, not batches or Job rows (which the task-data sweep deletes). At most **3 requests to each portal in any rolling 24 hours** (E22-8), including attempted failures; each slot names its portal (`sourceRequestPortals`), and one from before counts against every portal. Admission reserves a slot for every search on every portal it asks, atomically; a batch waits when a portal lacks room, rather than running a subset. Dispatch timestamps move slots to actual attempt time. Interrupted scans conservatively keep every reserved slot, even if not sent, because dispatch and persistence cannot be atomic; reconciliation marks their outcome interrupted. Manual runs also wait at least an hour after the previous run. AI evaluation and drafts use the shared `agentMaxScores` and `agentMaxDrafts` limits.
- **Schedule** (`schedule.ts`): a timer in the process, like the nightly backups, that checks every 15 minutes and starts the day's batch after `agentHour` in `lastKnownTimeZone()`, with an additional wake at quota expiry. Budget deferral can shift the effective daily run time until the whole batch fits. Run one app instance. At startup, candidates left DRAFTING go back to SCORED.

Recurring searches are stored in `AgentSearch`, through `src/lib/agent/searches.ts` (`listAgentSearches`, `saveAgentSearch`, `deleteAgentSearch`). `src/lib/agent/search.ts` shares the normalized input schema and fixed cap of three with forms. Settings uses authenticated Server Actions for create/edit/reorder/toggle/delete; execution reads the collection directly, with no legacy settings bridge. Toggles patch only `enabled` by ID under the shared search-write lock and validate the current query's country when enabling, so a stale tab cannot overwrite another tab's name, query or order. Explicit editor saves still replace the submitted form values; they are not a general edit-conflict merge. Writes and imports serialize the cap check with a transaction advisory lock; disabled searches count too. Attribution takes the same lock before reading, so imports and wipes cannot remove its foreign-key targets mid-write. `AgentCandidateSearch` links only kept candidates, with immutable name snapshots and a nullable search link, so renaming or deleting a search doesn't rewrite history. Deleting a search leaves candidates, applications and historical labels intact; deleting a candidate cascades its attribution. Candidate dismissal takes the same lock and deletes its attribution, including deleted-search labels. Undo restores the candidate's content, not its old labels. `attributeAgentCandidates()` checks eligibility through its transaction and links source results to existing candidates, including overlaps, without storing raw result pages. Later independent saves or dismissals in Positions do not erase historical candidate labels.

Backup/export schema **11** includes `agentSearches` and `agentCandidateSearches`, with stable IDs, query/order/enabled state and historical labels (including deleted-search labels). Imports of schemas 1–10 convert a meaningful `agentQuery` setting to “My search”, repairing optional fields just like SQL, without inventing past attribution. SQL performs that conversion during an upgrade and removes the setting; v8 imports ignore `agentQuery`. Provider credentials remain global and excluded unless explicitly requested on export. The `agentRuns` ledger is installation-local, excluded from exports and preserved across imports so a restore cannot reset quota. Delete everything removes it with searches, candidates and attribution.

Per-search history reports **source collection**, not successful AI evaluation: found/new counts can overlap between searches and precede batch dedupe/scoring. A completed source request can coexist with model failure; its batch outcome is shown separately. Candidate attribution retains historical names after search rename/delete, but candidate dismissal removes it. Rendering is read-only: it shows interrupted reservations when no queued/live scan owns them, without acquiring the execution lock or changing the ledger; the next scan persists reconciliation under execution ownership. The broader scan-versus-destructive-import lifecycle race is pre-existing and not solved by the narrow attribution lock: an import/wipe can replace scan inputs while a batch is in flight. Do not treat that lock as whole-scan lifecycle serialization.

The end-to-end specs `e2e/agent.spec.ts` and `e2e/agent-searches.spec.ts` run against the fake JSearch and fake AI, which scores by title (`posting_score` in `e2e/fake-ai.mts`). They cover multiple-search CRUD, cross-tab cap/stale errors, source partial failure, shared quota/score limits, attribution after rename/delete, v8 exports, mobile layout and accessibility. Database tests cover migration/bootstrap, backup round-trips, exclusion/overlap, reservation accounting and schedule deferral. No real source or paid AI requests are needed.

## Safety check

hunt checks every posting for the signs of a fake job, and can look an employer up. All of it is in `src/lib/safety/`:

- **`rules.ts`** reads a posting's wording and links (`checkPosting`), in English and French, with no AI and no request. One danger sign (a fee, bank details or codes, pay by mobile money or crypto) gives "Likely a scam"; two or more cautions give "Check before you apply"; otherwise "No warning signs found". It's pure and runs in the browser too, so nothing is stored: screens work it out when they show a posting. To add a sign, add its cue and a case to `rules.test.ts` for both a scam that has it and a real posting that mustn't trip it. No wording may call a posting or an employer safe.
- **`employer-site.ts`** finds the employer's own website from the posting (an address to write to, or a link that carries the company's name), and **`employer.ts`** reads it (`checkEmployer`): robots.txt first, then the home, About and careers pages, one at a time, through the same guarded fetch Startups uses, stopping at 403 or 429. **`rdap.ts`** asks `rdap.org` when the web address was registered. With an AI model, the `employer-brief` task adds a summary. What's found is kept per company in `EmployerCheck` for 30 days (`EMPLOYER_CHECK_VERSION`), and left out of exports.
- **`blocked.ts`** is "Never show this company" (`BlockedCompany`, matched with `companyKey`): `keepFound` in `src/lib/library.ts` stores a blocked company's new postings as dismissed, and the job agent lists them under Skipped.
- **`actions.ts`** has the Server Actions; `src/components/safety-notice.tsx` and `employer-check.tsx` show the results.

The job agent (`src/lib/agent/run.ts`) never scores or drafts a likely scam, and after a run looks up the employers of up to `AGENT_EMPLOYER_CHECKS_PER_RUN` best finds, without the AI model. The MCP connector's `get_posting`, `search_jobs` and `more_jobs` answers carry the verdict. `e2e/safety.spec.ts` covers the flow from a pasted posting to Mark as sent, and blocking a company; there, **Check this employer** reads a site the fake job sources serve (`portside.example`) and asks the same fake for its registration date, so no test goes to a real website or registry.

## Apply queue and the record

hunt never sends an application: the user applies on the employer's page and says so. What they said is kept, with its date, in `ApplicationEvent` (`src/lib/application-events.ts`), the application's record, next to `StatusEvent`, which stays the status history with its Undo:

- **`APPROVED`**: the user approved a job agent draft (`approveCandidate`), or sent an application nothing had approved before.
- **`SENT_CONFIRMED`** `{ via }`: the first send, written by `applyStatusChange` (`src/lib/status-changes.ts`) in the same transaction as the status change, whichever screen it came from: Mark as sent, the apply session, the board, or Send with Gmail (`via: "GMAIL"`, which goes out on the user's click). Undoing that status change deletes it.
- **`SAFETY_ACKNOWLEDGED`**: the user marked it as sent past the scam warning.
- **`SENT_SUGGESTED`** `{ status, by }`: an app connected through the MCP connector said it was sent. The connector's `set_application_status` never applies a status that would mean "sent" to an application whose `sentAt` is empty, and never approves or moves a draft with `awaitingReview`: it calls `suggestSent()` and tells the app to send the user to hunt. The user answers with `answerSentSuggestion` (`src/lib/status-actions.ts`) from the notice on the application (`sent-suggestion.tsx`) or from the dashboard's Needs you ("Confirm"); yes goes through `applyStatusChange` like any send of their own, no deletes the suggestion.

Only call `applyStatusChange` for something the user did or confirmed. A new kind needs its detail's schema in `application-events.ts` and its wording in `recordText` (`src/lib/activity.ts`), which draws the record on the application's timeline; no wording may say hunt sent an application.

Two more kinds are logged by hand on an application that was sent (`src/lib/journey-actions.ts`), so its journey is whole without Gmail:

- **`REPLY_LOGGED`** `{ kind, text, summary }`: "They replied" (`journey-strip.tsx`): the kind of reply (`ReplyKind`), dated the day it came, with its text when the user pastes it. `logReply` changes no status: it returns the one that reply leads to (`SUGGESTED_STATUS`, when `worthSuggesting`), and the dialog offers it. "Read it for me" (`readPastedReply`) runs the `classify-reply` task on the pasted text and saves nothing.
- **`FOLLOW_UP_SENT`**: "I followed up" (`logFollowUp`), and "I sent it" on a drafted follow-up (`markMessageSent`).

Both set `contactedAt`, which restarts "Quiet for"; `removeLogged` takes one out again and puts `contactedAt` back to the one before. `journey()` (`src/lib/journey.ts`) reads the stages and their dates from the status history for the strip across the application's page, and `activityTimeline()` merges notes, status changes, the record, the application's mail, its interviews and its offer into the Notes tab's timeline. The dashboard's **What's working** (`whatsWorking()` in `src/lib/dashboard.ts`, `working-card.tsx`) counts the period's sent applications by source (the posting's or the agent find's portal, Startups, or "Added by hand"), by origin and by `sentVia`, with heard back and interviews counted like the funnel. `e2e/journey.spec.ts` covers all three.

**To apply** (`/apply`, `src/lib/apply-queue.ts`) lists the drafts that are approved and have a resume or a letter, the soonest closing date first, with the job agent's drafts still waiting for review above them. Its session (`apply/apply-session.tsx`) shows one at a time and reuses Ready to send's steps (`ready-to-send.tsx` with `inSession`) and `MarkAsSent`, labelled "I applied". **Where I applied** is the Applications list with `?sent=1`, and `GET /api/applied` (`src/lib/applied-list.ts`) is the same as a CSV; cells that start like a formula get a leading apostrophe. Exports carry each application's record since version 18. `e2e/apply.spec.ts` covers the session, the CSV and an app's suggestion.

## Phones and narrow windows

hunt works from 360 px wide up. Below Tailwind's `lg` (1024 px), the sidebar is a menu that slides in (`sidebar-frame.tsx`), opened from a tab bar at the bottom with the four places used most. Its rules:

- **Padding:** pages use `px-4 md:px-10`, never a bare `px-10`.
- **One copy of each control in the DOM.** What only a phone shows is rendered behind `useMediaQuery` (`src/hooks/use-media-query.ts`), not hidden with CSS: jsdom has no CSS, so a CSS-hidden duplicate breaks component tests and doubles a screen reader's links. The hook is false on the server, so the server renders the wide page; the tab bar and the application cards come in after it loads.
- **Wide tables:** below `md`, a table either becomes cards (`applications/table.tsx`) or sits in `overflow-x-auto`.
- **Sessions used one item at a time** (Apply, Quick review) add `PHONE_SHEET` and `PHONE_ACTIONS` (`src/components/ui/phone-sheet.ts`): full screen, buttons kept at the bottom, 44 px touch targets where the pointer is a finger, and no keyboard hints.
- **Fixed things at the bottom** (toasts, notices) sit above the tab bar: `max-lg:bottom-[calc(72px+env(safe-area-inset-bottom))]`.

**Installing as an app:** `src/app/manifest.ts`, the `viewport` export in `src/app/layout.tsx`, and `public/sw.js`, which caches only `public/offline.html`. Never let it cache pages or API answers: they hold the user's data. The proxy lets these files through without a session, and the CSP allows `worker-src 'self'`. The worker is registered in production only, and not in the desktop app.

**Tests:** the `phone` project in `playwright.config.ts` runs `e2e/phone.spec.ts` on a Pixel 7's screen with touch: every main screen fits and passes axe, the tab bar and menu, the cards, the apply session and the install files. The `chromium` project skips it.

## Deploying and guidance

- **Documents without a job:** a set of documents (`/documents`) is an `Application` row with `documentsOnly = true`, so editing, the refine chat, versions, themes and PDFs work on it unchanged, and its page is `ApplicationView` with `documentsOnly` hiding the status, fit, posting, email and notes. `src/lib/document-sets.ts` makes, copies and promotes sets (`makeSetAnApplication` clears the flag). Writing goes through `writeApplicationJob`: with a description it reads it first (`readPosting`), without one the prompts get `forRole` (`TARGET_ROLE_RULE`, `TARGET_LETTER_RULE` in `prompt-parts.ts`), so nothing is matched and no employer is made up. **The guard:** every list, count or total over applications spreads `TRACKED` (`src/lib/tracked-only.ts`) into its `where`; `tracked-only.test.ts` fails when a query neither does nor is listed there with a reason, and `documents-only.db.test.ts` checks the board, dashboard, Apply queue, mail choices and Jump to. A new query over applications needs `...TRACKED`. Sets are in the export (schema version 21) and not counted as applications in the import summary. `/applications/[id]` redirects a set to `/documents/[id]` and back.
- **Published image:** `.github/workflows/image.yml` builds `ghcr.io/saddockaime/hunt` for amd64 and arm64 on each `v*` tag, each on its own kind of runner, then joins them under `:<version>`, `:<major>.<minor>` and `:latest`.
- **One container:** `compose.lite.yml` runs the image with SQLite in the `/data` volume; `compose.caddy.yml` adds Caddy for HTTPS. `docs/install.md` is the user's guide to both.
- **`DOSSIER_SECRET` is optional:** without it, `src/lib/generated-secret.ts` makes one in the data folder on the first start (`/data/secret`, mode 600) and logs where. `env.ts` applies it before validating, so everything else reads `env.DOSSIER_SECRET` as before.
- **Two-step sign-in:** `src/lib/auth/totp.ts` (RFC 6238, no dependency) and `src/lib/auth/two-step-store.ts`, a file beside the password's in the data folder, not a setting: exports, imports and Delete everything leave it alone, and choosing a new password with **Forgot your password?** (or `./hunt.sh reset-password`) removes it with the password. Sign-in checks the code after the password, inside the same throttled attempt. The QR code is drawn with `uqr`.
- **Company boards:** GREENHOUSE, LEVER, ASHBY, WORKABLE, RECRUITEE, TEAMTAILOR and BAMBOOHR are built-in portals (`src/lib/portals/built-in/`) that read a list field's boards, one request each (`search.each`). Recruitee, Teamtailor and BambooHR give each company an address of its own (`acme.recruitee.com`): a host `*.recruitee.com` stands for every name under it, a pasted link gives the board from that name (`list-field.ts`), and BambooHR's posting ids carry the board (`acme/305`) so its details request can split them with `|before:/` and `|after:/`. SmartRecruiters isn't one: its API's robots.txt turns programs away. A list field may carry a `default` (names), which `resolveJobSearchConfig` uses until the user saves a list (an emptied one stays empty, so `savePortalField` saves `""` for such a field). The portals are off until switched on, and the setup guide doesn't tick them. The catalog also lists GREENHOUSE, LEVER, ASHBY (and HIMALAYAS) with the same ids: the bundled one is used while its version isn't older than the catalog's, so keep ours equal to the catalog's until we mean to differ. The country filter (`src/lib/job-search/regions.ts`) knows countries, regions and, from `cities.ts`, a list of cities, because boards often give a place as only a city; add a city there when a real posting is kept or dropped wrongly.
- **How a posting asks for applications:** `src/lib/apply-way.ts` works out, from the posting's text and the links, whether it asks for an email (with the address), for the employer's own page, or isn't clear, and Ready to send, the apply session and the Email tab lead with that way. A job source's own apply link (`applyLink` in a portal config, read by the engine) is kept as `Posting.applyUrl`, `AgentCandidate.applyUrl` and, when an application is made, `Application.applyUrl` (found by the posting's link in `application-create.ts`). The user's choice is `Application.applyWay` (and `applyEmail`); null means "work it out". Nothing is fetched or sent.
- **First password and Forgot your password:** `src/lib/auth/owner-code.ts`. `/first-run` and `/reset-password` ask for a one-time code that hunt writes to `setup-code.txt` or `reset-code.txt` in the data folder; reading that file is the proof of being the owner. Codes work once, are kept while still good (so a stranger can't swap them), and five wrong tries throw one away (a setup code is replaced at once); tries also count as sign-in attempts. A reset code lasts 15 minutes; the setup code, made at start-up and printed there, until the password is chosen. Both pages use `src/components/owner-code-form.tsx`; `install-kind.ts` says how to read the code: open the file without Docker, `./hunt.sh setup-code` / `reset-code`, or `docker compose … exec app cat`.
- **Google:** Settings → Google's steps link each page of Google Cloud Console; `src/lib/google/redirect-check.ts` warns about an address Google would refuse; **Test connection** (`google/test-connection.ts`) makes one read-only request per permission.
- **Guidance:** the dashboard's Get started list (`src/lib/get-started.ts`, its states in `get-started-data.ts`) and `/help`. When a setting becomes worth a step, add it to both.
- **Screenshots:** `HUNT_SCREENSHOTS=1 yarn playwright test e2e/screenshots.spec.ts --project=chromium` after a build writes `docs/screenshots/` from the demo data.

## Mailboxes

Besides the Gmail API, one mailbox in `MailAccount` (`src/lib/mail/`), read and sent from like Gmail:

- **Kinds:** `IMAP` (IMAP with `imapflow` for reading, SMTP with `nodemailer` for sending, an app password) and `MICROSOFT` (Microsoft Graph with the user's own app registration, `mail/microsoft.ts`, connected through `/api/microsoft/connect` and `/callback` with PKCE, like Google's). The password or refresh token is `MAIL_SECRET`, the app registration's secret `MICROSOFT_CLIENT_SECRET` in settings. Neither is exported.
- **Ids and threads** (`incoming.ts`): Gmail's are kept as Gmail gives them; others are prefixed (`imap:<Message-ID>`, `ms:<Graph id>`), and their thread is `mail-thread:` plus the conversation's first Message-ID, from References, In-Reply-To or its own. Mail hunt sends by SMTP or Graph gets a Message-ID of its own (`mail/route.ts`), so the employer's reply lands in its thread.
- **Keeping mail** (`keep.ts`): `keepMails()` is the one pipeline for every mailbox: noise, scope, matching to applications, saving, and having the AI read the replies (`read-reply.ts`). Gmail's check (`google/sync.ts`) and the mailbox's (`mail/sync.ts`) each fetch, then hand it what's new. The inbox timer runs both.
- **Sending** (`route.ts`): `sendingRoute()` picks Gmail while it's connected and may send, otherwise the mailbox, otherwise Gmail anyway so its refusal says what to fix. `deliver()` sends one mail that way. `google/send.ts` uses it for every send; each is still the user's own click.
- **Settings → Mailbox** (`settings/mailbox-section.tsx`, `mail/actions.ts`): Connect signs in to both IMAP and SMTP before saving; providers' servers are in `presets.ts`. Only TLS: implicit on 993 and 465, STARTTLS required on other ports.
- **Not tested against the real services:** the IMAP and SMTP code runs against mocks, and the Graph calls (`$filter` on the inbox's delta, `internetMessageHeaders` in its `$select`) follow Microsoft's documentation. Try a real mailbox before relying on a change there.

## Writing style

What hunt writes for an employer should read as a person wrote it, in the way that language's letters go (`src/lib/writing/`, all pure and client-safe):

- **`packs.ts`**: a style pack per language: the sign-off for each tone, the conventions a reader expects, and the phrases that read as stock or machine-written, each with a plainer way. English and French are full. German, Dutch, Spanish, Italian and Portuguese have their closings. Swahili and Kinyarwanda carry conventions only, until a native speaker reviews fixed phrases for them; then add their `signOffs` and `avoid`. `signOffFor()` is the one place a letter's sign-off is chosen: the language's own for the tone, else the model's, else English's.
- **`writingStyle(language, { resume, voice })`** in `src/lib/ai/tasks/prompt-parts.ts` gives every writing task the general rules (varied sentence length, concrete details, no triads, no "not only… but also", no em-dashes), the pack's conventions and its phrases. A resume gets only the phrases and the dash rule: its bullets start alike, with a verb. `voice` is the sample under Settings → Documents → **Your writing voice** (`writingVoice`, carried in `TaskOptions.voice` by `loadTaskOptions()`).
- **`polish.ts`** tidies the typography of what the model wrote before it's saved: dashes, spaces, Markdown, French spacing and quotes. It never changes a word.
- **`check-style.ts`** (`checkStyle`) finds what reads as generic in one part: the pack's phrases, a sentence over 40 words, sentences that start alike, mostly "I", an even beat, an em-dash, an exclamation mark. `UnitFrame` shows it as **Reads as generic** next to the fact guard's note, worked out as it's drawn.
- The templates used without AI (`letter-template.ts`, `follow-up-template.ts`) have a default per language where hunt has one (English and French).

To add a phrase, add it to the pack with its `instead`, and a case to `check-style.test.ts` for a letter that has it and one that mustn't trip it.

## Less typing

What saves the user typing where they apply, all of it working without AI:

- **Answers for forms** (`Answer`, `src/lib/answers.ts`, `answers-data.ts`, `answer-actions.ts`): questions and answers shared by every profile, like the facts, edited in Profile → Answers for forms (`profile/answers-section.tsx`). The filled ones are copy chips in Ready to send and the apply session. `loadAnswerFacts()` gives them to the AI as "Question: answer" lines, only for tasks that write a message or answer a question (`write-message`, `draft-reply`, the chat's Ask, `answer-form`), never for a resume or cover letter. With AI, **Paste its questions** runs the `answer-form` task (`answerFormQuestions` in `src/lib/apply-actions.ts`); the pasted form is untrusted text, like a posting, and nothing is saved.
- **Closing dates** (`src/lib/closing-date.ts`, pure): `Posting.closesAt` and `AgentCandidate.closesAt` come from a portal config's `closesAt` value (ReliefWeb's `fields.date.closing`, JSON-LD's `validThrough`), else from a cue in the text (`closingDateInText`, English and French). `closesAtOf()` is the one place that decides. Every way of making an application copies it to `Application.deadline` (`deadlineOf` in `application-create.ts`), which `saveDeadline` changes. Positions shows and sorts by it (`sort=closing`), the job agent ranks what closes within `CLOSING_FIRST_DAYS` first and skips what has closed (`SkipReason` `closed`), the calendar shows each draft's day as an all-day `deadline` item (`google/calendar-data.ts`, never written to Google), and the daily check sends `deadline.soon`, off by default.
- **Pasting a link to one posting:** `src/lib/link-only.ts` (`linkOnly`, `firstLink`) says whether pasted text is only a web address. In New application, **Read the posting** fetches such a link first (`fetchPostingText` → `readPostingLink` in `src/lib/posting-sources.ts`, then reads the text it brings). `readPostingLink` refuses LinkedIn and Himalayas up front without a request, reads a Workable link from Workable's public job API (the page is built in the browser), and sends any other link to `fetchPosting` (`posting-fetch.ts`: JSON-LD first, else the page's text from its first heading). A page that gave only a cookie notice or menu is `doubtful` and stops before the AI. The employer's own apply address found in the page's data (`applyUrl`) is kept on the Application. `/new?link=` (also the PWA share target in `manifest.ts`, and Jump to when a web address is typed) only fills the box; nothing is read until the user presses the button. A new job system is added to `posting-sources.ts` only after checking it against a real link.
- **Following replies:** hunt never moves an application on its own. `readReply` (`mail/read-reply.ts`) has the AI read each kept reply and keep a suggested status on the mail (`suggestedStatus`); `loadApplicationRows` turns the latest worthwhile one into `row.suggestion` (`kind: "mail"`), and a Sent or Screening application quiet for `CLOSE_AFTER_DAYS` (30) gets `kind: "quiet"`. `SuggestionChip` (`applications/suggestion-chip.tsx`) shows either on the board card and the list row: the mail's goes through `applySuggestedStatus` (or Not now), the quiet one through `changeStatus` to Rejected, both with Undo. `src/lib/reply-tracking.ts` says whether anything is reading replies (a mailbox, Read replies on, an AI provider, no sign-in problem); `reply-tracking-data.ts` loads it for the Applications page (a notice only when applications wait on replies and nothing reads them) and the application's journey strip.
- **The front door** (`src/app/home`): the page a signed-out visitor sees first. `proxy.ts` shows it at a signed-out `/` (and a new copy's `/`, before a password is chosen) by rewriting, so the address stays `/`; `/home`, where the rewrite lands, passes the proxy for everyone (it holds nothing), and signed in it redirects to the dashboard. The desktop app is left out: it signs itself in. It's static (`home-view.tsx`: a made-up sample board, the four steps, where this copy keeps data) and holds nothing; `whereHuntRuns` (`lib/where-hunt-runs.ts`) reads the address the page was opened at to say "this computer" or "this server", and the sign-in pages use the same line. It names no host and doesn't say what built hunt.
- **Still open?** (`src/lib/still-open.ts`): in the apply session only, one request for the posting's page per address in six hours, after robots.txt, through the guarded fetch Startups uses. 404 or 410, or a closed cue on the page (`closedCue`), gives a warning; 401, 403 and 429 mean "left alone" and say nothing. It never says a posting is open.
- **Follow-up without AI** (`src/lib/follow-up-template.ts`): the template in Settings → Documents with the blanks `{company}`, `{role}`, `{name}` and `{date}`. Without an AI provider, Draft a follow-up calls `draftFollowUpFromTemplate`, which saves the same `messageDraft` the AI task would, marked `hunt-follow-up-template@1`.
- **Applied before** (`src/lib/applied-before.ts`): what was already sent to a company, matched with `companyKey`, shown in New application's review, the apply session, Ready to send and the job agent's finds.

`e2e/less-typing.spec.ts` covers the answers, the day to apply by, the still-open check (against `quayjobs.example` on the fake job sources, a site of its own so no other spec's count of requests depends on it) and the applied-before note. The e2e server always has an AI model, so the template follow-up is covered by `apply-actions.db.test.ts` and `application-view.test.tsx`. Exports carry the answers and the closing dates since version 19.

## Notifications

Settings → Notifications (E26) sends events to the user's channels: an email over SMTP (`nodemailer`), a webhook, or an ntfy topic. Each type formats the same message its own way (`src/lib/notifications/send.ts`): an email gets a subject, the text and the link; a webhook the whole event as JSON, signed with the channel's secret in `X-Dossier-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`; ntfy the title, the text and the link as the tap action, through its JSON publishing. Addresses on the local network are allowed, since the user sets them. Each channel's secret (the SMTP password, the webhook's signing secret, which Dossier makes, or the ntfy token) is encrypted with `DOSSIER_SECRET`, never exported, and kept on import by the channel's id.

To add an event:

1. Add its data to `EventData` and its entry to `EVENTS` in `src/lib/notifications/events.ts`: the grid's label and hint, whether it's on by default, how it builds its title, text and `path` (a page of Dossier's, made absolute with `DOSSIER_PUBLIC_URL` or the address the user last opened, and left out on the desktop app's "On this computer") or `url`, and, for "Only when there's something new", `hasNews`. The data is what a webhook gets: never profile content, documents, posting descriptions, mail content or keys.
2. Call `emit("<name>", data)` where it happens (`src/lib/notifications/notify.ts`). It builds the message once, creates a `NotificationDelivery` for each channel that wants the event (its own choice in the grid, else the event's default) and queues one `notification-delivery` job each, beside the AI jobs. It never fails the caller.

Where each event is sent (E26-4 to E26-7): **agent run finished** after a scheduled run only (`runSummary()` in `src/lib/agent/run.ts`; Run now and Positions' searches never send it), linking to Positions filtered to its one search, or to everything the agent found when it ran several; **portal withdrawn** and **portal update** after a catalog read that brought something new, once per withdrawal and per version (`src/lib/portals/notices.ts`, remembered in `portalNotices`); **draft ready** when the agent prepared a draft on its own (`agentDraftJob` with `auto`); **reply arrived** from the scheduled Gmail check only (`syncInbox({ notify: true })`), with who replied and about which application; and **interview tomorrow**, **follow-up due** (the dashboard's `quietApplications()`) and **new version** from the daily check at 18:00 in the user's time zone (`src/lib/notifications/daily.ts`, once a day by `notificationsDay`; a version once by `notifiedVersion`).

A failed delivery is tried again after 1, 5 and 30 minutes, then marked failed; a channel with 10 failed deliveries in a row is paused until the user resumes it. A timer every minute (`startNotificationSchedule()`) queues what's due, and the log keeps the newest 200 deliveries; Settings shows 50. Send a test sends at once and logs the result.

## Usage ping

The usage ping is opt-in. A production server asks once after sign-in (`src/app/(app)/usage-ping-dialog.tsx`, shown by the signed-in layout while nobody has answered and `DOSSIER_TELEMETRY` isn't set) and sends nothing before a yes. After one, on each day someone signed in opens a page, it sends `https://telemetry.dossier.aien.me/ping` the install's random ID and the version, once (`src/lib/usage-ping.ts`, called with `after()` from the signed-in layout). `DOSSIER_TELEMETRY=on` or `off` answers in advance and wins while it's set.

The answer, when it was given and the version of the question's text are the settings `usagePingChoice`, `usagePingChoiceAt` and `usagePingChoiceText`; the ID and the day of the last ping are `usagePingId` and `usagePingDay`. Exports leave them all out and imports keep them (`INSTALL_SETTINGS` in `src/lib/data-export.ts`). A no deletes the ID. When the question's text changes, raise `USAGE_PING_TEXT_VERSION`, and everyone is asked again. Development servers and tests never ask or send it (`NODE_ENV` isn't `production`). The end-to-end run is a production build: `resetData()` answers no, `e2e/usage-ping.spec.ts` asks, and a yes goes to the fake job sources (`DOSSIER_USAGE_PING_TEST_URL`), never the project.

The receiving end is a small service on the project's own server that isn't published with the app. Change what the ping sends only together with it, the wiki's [Privacy](https://github.com/AienTech/dossier/wiki/Privacy) page and Settings → About.

## Announcements

The project can publish short notices, such as a security fix, and each page shows them in a card over the page (`src/app/(app)/announcement-notice.tsx`), one at a time, until they're dismissed. The sidebar's notice is for updates only. The signed-in layout starts the check after a page load, using the settings it read anyway, so a page costs nothing until a check is due (`src/lib/announcements/check.ts`). When to ask next comes from the answer's `Cache-Control`, between 1 hour and 7 days.

- **The request carries nothing about the install,** only `User-Agent: Dossier`. Which notices apply (version range, expiry, dismissed) is decided on the install (`src/lib/announcements/visible.ts`).
- **A failure changes nothing:** the last good answer stays, and nothing is shown or logged.
- **Notices are plain text,** with one optional link, which can go anywhere on the web. Anything but `http` or `https` is dropped, because the link becomes an `href`. This is not a channel for advertising.

The answer and the dismissed IDs are the settings `announcementFeed` and `announcementsDismissed`, which exports leave out and imports keep (`INSTALL_SETTINGS` in `src/lib/data-export.ts`).

The backend is the project's own service and isn't published with the app. `src/lib/announcements/api-v1.schema.json` is a copy of its contract, and a test compares it with what the app reads, so update the copy when the contract grows. The API only grows, so the app ignores what it doesn't know.

A production server asks `https://api.dossier.aien.me/v1`. A development server only asks while `DOSSIER_API_URL` is set, and then on every page, so a change shows without the wait: the first reload asks, and the next one shows it. To try it against a local copy of the backend, set that variable, for example in an untracked `compose.override.yml`. The variable isn't in `.env.example` or `compose.production.yml`, because nobody running the image needs it. `e2e/announcements.spec.ts` points it at the fake job sources.
## The desktop app

`desktop/` is the app for Linux and Windows, built with Electron. One download, two modes, chosen on first launch: **On my server** opens the user's own hunt in a window, and **On this computer** runs hunt itself. There's no auto-update: people download each new version from the release page.

It has its own `package.json` and `yarn.lock`, so the image doesn't carry Electron.

The window has no title bar or menu row of the system's. `desktop/bar/` is the app's own top bar, with the system's window buttons drawn over it, and the page is a view below it, so no server version has to know about the bar. The bar takes its colours from the page's `body` (`bar-colors.ts`), read again when the page loads and when the `dossier_theme` cookie changes.

On this computer runs the same standalone server as the image, on a plain Node binary that ships inside the app, and on SQLite in the user's app folder. So nothing native is built for Electron, and an Electron update, which is how Chromium's security fixes arrive, can't be held back by it. `desktop/scripts/prepare-server.mjs` puts it together for one platform, checking every download against a pinned hash, and the app's own Chromium prints the PDFs (`print-service.ts`, `src/lib/pdf/desktop-print.ts`). The server listens on 127.0.0.1 only. The app makes a secret on first launch and a token at each launch, and signs itself in with the token (`src/lib/desktop.ts`): there's no password, but the sign-in page stays, so other programs reaching the port get nowhere.

Migrations run without Prisma's tools (`server-tools/migrate.mjs`) and **not in a transaction**, because SQLite ignores the files' `PRAGMA foreign_keys=OFF` inside one, and rebuilding a table would then delete the rows that point at it. It copies the database first, and refuses a database from a newer version.

A view showing a server has no preload and is treated as any web page: other sites and mail go to the system browser (`window-rules.ts`), and the page may ask for nothing but writing to the clipboard, for the app's Copy buttons. Only the app's own start screen and bar get the small APIs in `preload.ts` and `bar-preload.ts`.

### Building and releasing it

`.github/workflows/desktop.yml` builds the Linux (AppImage, .deb) and Windows (installer) downloads when a version tag is pushed, and publishes them as that tag's GitHub release, which is also what hunt's update check reads. To release:

```bash
# set the same version in package.json and desktop/package.json, write the notes
# in docs/releases/v1.16.0.md, commit both, then:
git tag -a v1.16.0 -m "What's new in 1.16.0"
git push origin v1.16.0
```

The release's notes are `docs/releases/<tag>.md`: the workflow makes the release from that file (a tag without one uses the tag's message). Fixing the notes later is a commit to that file on `main`: `.github/workflows/release-notes.yml` puts it on the existing release, and changes nothing else about it.

To build the Linux app on your own computer (Node 24 and Yarn 4 on the host):

```bash
yarn install --immutable && yarn generate && yarn build
node_modules/.bin/esbuild prisma/seed.ts --bundle --platform=node --format=esm --target=node24 \
  --external:pg-native --external:better-sqlite3 --outfile=.next/desktop-seed.mjs \
  --banner:js='import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'
rm -f .next/standalone/.env*   # Next.js copies .env files in; never ship them
cd desktop && yarn install --immutable && yarn build
yarn prepare-server --platform linux
yarn electron-builder --linux AppImage
```

The AppImage lands in `desktop/release/`.

## Tests and checks

Tests use [Vitest](https://vitest.dev) and run inside the container like everything else. Which to run when:

```bash
scripts/check-fast.sh         # while working: types, lint on changed files, the tests they reach
docker/bin/yarn check:full    # before a release: lint, types, knip, every test with coverage
scripts/e2e.sh                # before a release: every browser test (see below)
```

And the single steps:

```bash
docker/bin/yarn test          # run all tests once
docker/bin/yarn test:watch    # re-run tests on change
docker/bin/yarn test:coverage # run once with coverage (add --coverage.reporter=html for pages to browse)
docker/bin/yarn lint
docker/bin/yarn typecheck     # generates Next.js route types, then runs tsc
docker/bin/yarn knip          # unused files, exports and dependencies
```

Tests use half the processors, so a running development server keeps working; `HUNT_TEST_WORKERS=100%` (and CI) uses them all. Measured times are in [docs/dev/test-timings.md](docs/dev/test-timings.md).

Put tests next to the code they cover. `*.test.ts` files run in Node (server code, pure logic);
`*.test.tsx` files run in jsdom with [Testing Library](https://testing-library.com) and its `jest-dom` matchers (components and hooks).
`*.db.test.ts` files run against a real Postgres database: `dossier_test` on the same server (or `TEST_DATABASE_URL`), which is created and migrated at the start of each run. Each test worker then gets its own copy (`dossier_test_w1`, `dossier_test_w2`, …, made by `src/test/db-global-setup.ts`), so these files run side by side, and each test empties its worker's copy with `resetDatabase()` from `src/test/db.ts`.
They refuse to run against a database whose name doesn't end in `_test`, so your development data is never touched.
With an SQLite `DATABASE_URL`, they run against copies of the file next to it with `_test` added to its name (`file:/app/data/dev_test.db`, copied to `dev_test_w1.db` and so on).

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main`, every pull request and every version tag, except changes to documents only. Lint, type-check, knip and a dependency audit always run. The rest depends on what changed (next section): the unit and database tests on a Postgres service, the database tests again on SQLite when database code changed, and one build for the browser tests. A newer push to the same branch cancels the run it replaces, every job has a time limit, and the job "All checks" gives one result for the run. Actions are pinned by commit; to update one, change the commit and the version beside it. The coverage thresholds in `vitest.config.mts` ratchet: they sit a few points below the coverage when they were set, and a full run fails if coverage drops below them. Raise them when you add tests.

### Only the tests a change can reach

A run tests what the change can reach, and everything when that can't be worked out. `scripts/affected.mjs` decides, and writes its reasons on the run's summary page ("What this run tests").

- **Unit and database tests:** the tests that the changed files reach through their imports (`vitest related`). Coverage is for the whole of hunt, so the thresholds are checked on full runs only.
- **Browser tests:** the script follows imports from each screen (a `page.tsx` or `route.ts` under `src/app`, with the layouts above it) to every file the screen is made of. A changed file reaches the screens made of it. Those reach the spec files that visited them, which is written in `e2e/routes.json`. The spec files reached run whole; the tests tagged `@smoke` in the other spec files run too, as a net.
- **Everything runs** when the change touches what all tests are built on (`package.json`, the lockfile, `prisma/`, the test set-up, the workflow, the script itself), a file that runs for every request or at start-up (`src/proxy.ts`, `src/instrumentation.ts`), a file every screen is made of, a file no screen is known to use, or a kind of file the script doesn't know. It also runs for a version tag, and from "Run workflow" on the Actions tab.
- **A release waits for it:** the image and desktop workflows publish a tag only after CI's full run for that tag has passed.

`e2e/routes.json` is recorded, not written by hand. Specs import `test` from `e2e/test.ts`, which notes the paths each spec asks for when `E2E_RECORD_ROUTES` is set. Record it again when a full run says it's out of date (a spec visited a screen the file doesn't list), and after adding a spec file:

```sh
scripts/e2e.sh --record
```

On your machine, `scripts/e2e.sh --affected` runs the same choice for what differs from the last commit (or from a commit you name), and `node scripts/affected.mjs plan --files <files>` shows what a change to those files would run. The script has its own tests: `yarn test:scripts`.

What it can't see: one screen changing data that another screen shows, when the two share no code. That's what the smoke set and the full run before a release are for.

### End-to-end tests

[Playwright](https://playwright.dev) tests in `e2e/` click through the main flows in headless Chromium: signing in, the profile, the theme builder and PDFs, finding a job and applying from it, a new application, refining and undoing, the application email, the board and table, the dashboard, and export, delete and import. `e2e/accessibility.spec.ts` runs [axe](https://github.com/dequelabs/axe-core) on every screen and its open menus and dialogs (no serious or critical WCAG 2.2 AA violations allowed) and checks where keyboard focus goes. They run against a production build, on the standalone server the image uses, so build first:

```bash
scripts/e2e.sh                       # everything, in three runs side by side
scripts/e2e.sh --shards 1            # everything, one test at a time
scripts/e2e.sh --smoke               # the tests tagged @smoke, about two minutes
scripts/e2e.sh e2e/phone.spec.ts     # just these specs
scripts/e2e.sh --affected            # the specs your change can reach, and the smoke set of the rest
scripts/e2e.sh --record              # everything, and record which screens each spec visits
```

`scripts/e2e.sh` builds only when the sources changed since its last build (it keeps the build in the `hunt-e2e-next` volume, with a hash of the sources beside it), and skips the build's type-check, which `yarn typecheck` already does. By hand, it's `docker/bin/yarn build && docker/bin/yarn test:e2e` in one container. Each of the side-by-side runs has its own server, fakes, database (`dossier_e2e_1`, …) and data folder, 10 ports apart (`E2E_SHARD` in `e2e/support.ts`); inside a run, the tests still go one at a time, in order. `resetData()` puts the demo data back from a copy kept in the database's `e2e_snapshot` schema, made once when the run starts.

The run starts its own server on port 3100 with a separate `dossier_e2e` database (created and migrated on the way, put back to the demo data before the specs that change data), a fake OpenAI-compatible server on port 3999 (`e2e/fake-ai.mts`) that answers each AI task with plausible output, fake job sources on port 3998 (`e2e/fake-jobs.mts`), which the app reaches through `DOSSIER_JOBS_TEST_BASE_URL`, a variable for the tests only, and a fake Google on port 3997 (`e2e/fake-google.mts`) for sign-in, Gmail and Calendar (`DOSSIER_GOOGLE_TEST_BASE_URL`), which only comes into play once a spec enters an OAuth client in Settings → Google. The daily update check asks the same fake instead of GitHub (`DOSSIER_UPDATES_TEST_BASE_URL`), which says no release is out, so a spec can store the latest release itself, and so does Jev (`DOSSIER_TYPESAFE_TEST_BASE_URL`), with answers made from the questions. The same fake answers for the project's backend (`DOSSIER_API_URL`), with no notices until a spec says otherwise. Your development server and data are never touched: the tests refuse any database whose name doesn't end in `_e2e`. CI builds once, runs them in three jobs and keeps the report of a failed run as an artifact.

## The production image

The `Dockerfile`'s last stage is the production image (the `dev` stage is what Compose runs here). It holds the standalone Next.js server, Playwright's Chromium for PDFs, and Prisma's CLI for migrations, runs as `node`, and starts with `docker/start.sh`: `prisma migrate deploy`, the seed (compiled with esbuild at build time), then the server. To build and try it next to the development stack:

```bash
HUNT_NO_BROWSER=1 ./hunt.sh   # builds hunt:local and runs it as the Compose project "hunt"
```

`./hunt.sh` builds it from this folder as `hunt:local`. The published image (`ghcr.io/saddockaime/hunt`, from `.github/workflows/image.yml`) is built the same way.

**Keeping the image safe.** The base image is pinned by digest in the `Dockerfile`, so a rebuild is the same base every time. That also means its security fixes only arrive when you change the digest: nothing updates it. Each build in `image.yml` is scanned with Grype for high or critical vulnerabilities that have a fix, and a failure stops that version from getting a tag. When that happens, or about once a month, take the new digest and try the image:

```bash
curl -sI -H "Authorization: Bearer $(curl -s 'https://auth.docker.io/token?service=registry.docker.io&scope=repository:library/node:pull' | jq -r .token)" \
  -H 'Accept: application/vnd.oci.image.index.v1+json' \
  https://registry-1.docker.io/v2/library/node/manifests/24-trixie-slim | grep -i docker-content-digest
```

Put that into the first `FROM` line of the `Dockerfile`, then run `scripts/e2e.sh`. After a tag is published, the same workflow signs the image and attaches its bill of materials. `.github/workflows/image-scan.yml` scans `:latest` when you run it by hand (Actions → Image scan → Run workflow) and goes red when a vulnerability with a fix has turned up; nothing runs it on a timer. Action versions in these workflows are pinned by commit, and updated by hand, like the packages.

## Reset

```bash
docker compose down -v   # stops everything and deletes the database and node_modules volumes
```
