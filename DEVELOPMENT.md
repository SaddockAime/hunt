# Developing hunt

Next.js 16 (App Router), Prisma 7 and PostgreSQL 18, run with Docker Compose and Yarn 4. To install and run hunt, see the [README](README.md); for how it's protected, [SECURITY.md](SECURITY.md).

## Getting started

```bash
cp .env.example .env          # set DOSSIER_SECRET (openssl rand -base64 32)
docker compose build
docker compose up
```

Open [http://localhost:3000](http://localhost:3000). Source is bind-mounted, so edits hot-reload. On each start the `app` container runs `prisma generate`, `prisma migrate deploy`, the seed and `next dev`. The first account needs the setup code the server prints; set `DOSSIER_DATA_DIR=/app/data` so it lands in the folder (git-ignored).

This stack is the Compose project `hunt-dev`; `./hunt.sh` runs the production build as the project `hunt`, with its own settings and volumes. Work on hunt with `hunt-dev` only, and never point a test at `hunt`.

`.env.example` documents the variables. Server code reads them from the validated `env` object (`src/lib/env.ts`), and the server refuses to start when one is wrong.

### Without Docker, or with a different `.env`

See [Run it without Docker](README.md#run-it-without-docker). The Docker stack also reads `.env.docker` when it exists, and what's there wins over `.env` inside its containers. `POSTGRES_PORT` moves the Docker database off the port of a PostgreSQL server on your computer. If Docker made `node_modules` or `.next` in the repository, they belong to root: `sudo chown -R $USER:$USER node_modules .next`.

## Yarn

Dependencies live in the container (a `node_modules` volume). Run yarn through `docker/bin/yarn`:

```bash
docker/bin/yarn add <package>
docker/bin/yarn install   # after pulling changes to yarn.lock
```

## Database

Define models in `prisma/schema.prisma`, then:

```bash
docker/bin/yarn prisma migrate dev --name <migration-name>
docker compose restart app
```

The restart regenerates the Prisma Client. Prisma Studio: `docker compose up -d studio`, then [http://localhost:5555](http://localhost:5555); stop it when done.

The seed creates the built-in themes. Sample data (Jane Doe's profile and applications) goes into the first account, or into a new `jane@example.org` with the password `demo-password`:

```bash
docker/bin/yarn prisma db seed -- --demo           # refuses if there's a profile or applications
docker/bin/yarn prisma db seed -- --demo --reset   # deletes them first
```

JSON columns are validated with the zod schemas in `src/lib/application-data.ts`. Change an application's status only through `setStatus` in `src/lib/status-actions.ts` (or `changeStatus()` in client code, which adds Undo), so the funnel stays right.

## Accounts and whose data it is

Every query goes through the `prisma` client in `src/lib/prisma.ts`, extended by `src/lib/scope.ts`: it adds the current user to every read, change and create, and refuses data that points at another user's row. Who that is comes from the session, or from `runAs(userId, …)` in work outside a request (`src/lib/current-user.ts`); with neither, the query fails. `runAsEveryone` is for start-up and schedules; `forEachUser` does work account by account.

- A new model that holds a person's data gets a `userId` and goes in `OWN` in `scope.ts`, or in `THROUGH` when it's owned through another row.
- A new relation that creates user-owned rows inside another row's create goes in `NESTED_OWN`, and a new foreign key in `REFERENCES`.
- Raw SQL isn't scoped: filter by the user yourself.
- Settings are per user (`Setting`), except sign-up and job sources (`InstallSetting`); `src/lib/settings-data.ts` handles both.

`src/lib/scope.db.test.ts` checks the separation.

### Profiles

A user has one or more profiles, each a resume of its own. `Profile` holds its name, headline, summary and settings (`src/lib/profile-settings.ts`), and every section table has a `profileId`. The other basics, languages, facts and answers for forms are shared by a user's profiles. There is always one: `firstProfileId()` in `src/lib/profiles.ts` makes it. Each profile has the levels it's for (`src/lib/profile-levels.ts`), which scoring and the daily search wait for, and where it wants to work (`src/lib/profile-workplace.ts`). An application keeps the profile it was made from.

## Mutations and private routes

**Server Actions** are the default: `action(schema, handler)` in a `"use server"` file. It checks the session, validates the input with zod and returns `{ ok: true, data, toast? } | { ok: false, error, fieldErrors? }`. Throw `ActionError` for a message the user should read. `adminAction` is for what only an admin may change.

```ts
export const renameSearch = action(
  z.object({ id: z.string(), name: z.string().trim().min(1, "Give it a name.") }),
  async ({ id, name }, { toast }) => { … },
);
```

On the client, `toastResult()` from `@/components/toast` shows the toast or error.

**Route handlers**, wrapped in `route()`, are for files, uploads and progress streams. It refuses cross-origin and signed-out requests and marks responses `private, no-store`. Action bodies are limited to 1 MB, so large uploads go through a route.

`src/lib/session-audit.test.ts` fails when an action or route skips these.

## Sign-in

Accounts are `User` rows (`src/lib/auth/users.ts`): email, argon2id password hash (`password-hash.ts`), two-step (`two-step.ts`, `totp.ts`), admin. Invite codes are in `invites.ts`, reset links in `password-reset.ts`, and the first account's setup code in `owner-code.ts`. The session (`session.ts`) is an encrypted cookie carrying a fingerprint of the password hash and two-step, so changing either signs out the other browsers. Failed sign-ins are limited in Postgres (`login-throttle.ts`); to clear them while developing:

```bash
docker compose exec db psql -U postgres -d dossier -c 'DELETE FROM "LoginThrottle"'
```

## AI

Each user chooses a provider and saves their own key in Settings → AI key (`src/lib/ai`): OpenAI-compatible, Anthropic or Mistral. There is no server-wide key. Requests go only to public addresses unless `HUNT_ALLOW_LOCAL_AI=1`, and a redirect to another host is refused.

A server that speaks OpenAI's API with a difference gets an entry in `src/lib/ai/providers/servers.ts` and a case in `servers.test.ts`, not a provider of its own.

Long AI tasks are background jobs (`src/lib/jobs`): the page follows their steps and picks them up after a reload. A job runs as its user, one per user in each lane, and is deleted after **Keep task data for** (Settings → Your data). The prompts are in `src/lib/ai/tasks`; a fact guard flags names and numbers that aren't in the profile or the posting.

The tests use a mock provider. Live tests against real models are skipped unless asked for; see the top of `src/lib/ai/providers.live.test.ts`:

```bash
docker compose exec -e AI_LIVE=anthropic -e DOSSIER_AI_KEY=… app yarn vitest run src/lib/ai/providers.live.test.ts
```

## Job search

Jobs (`/jobs`) searches every source switched on that covers the search's country, four at a time, in the background. In the code, "job" means a background task, and a job ad is a "posting".

- `src/lib/job-search/`: the query and posting shapes, what each source covers, and `config.ts`: which sources are on and their keys, for the whole copy, set by an admin.
- `src/lib/posting-searches.ts`: a search and each source's state. `src/lib/library.ts`: every posting once per user, and which search found it. `src/lib/dedupe.ts` merges the same job from several sources; `src/lib/archive.ts` moves untouched postings to the Archive.
- Answers are cached in memory (`job-search/cache.ts`), shared by everyone.
- `src/app/(app)/jobs/local-boards.tsx` only links to local job sites; hunt never reads them without written permission.

### Portal configs

Each source is a config in `src/lib/portals/built-in/*.json`, read by the engine in `src/lib/portals`. A config is data, never code, and reaches only the hosts it lists.

- `format.ts` is the format, checked with zod and written as `portal-config.schema.json` by `yarn portal-schema`.
- `search.localFilter` reads a source whole and matches on the server; `search.keepMinutes` shares one download between searches; `search.each` asks once per entry of a list field, such as company boards.
- Feeds and pages are read only where robots.txt allows. A 403 or 429 is never worked around.

To add one, copy the closest config and test it against saved answers, as `engine.test.ts` does with `samples.test-data.ts`. Check first that the source's terms allow the use and what credit they ask for.

The live test is skipped unless `JOBS_LIVE` names sources, and spends their quota:

```bash
docker compose exec -e JOBS_LIVE=freehire app yarn vitest run src/lib/portals/live.test.ts
```

### Limits

In memory (`src/lib/rate-window.ts`): each account may start 60 AI jobs and 60 searches an hour (`jobs/runner.ts`), and each source gets at most 1,000 requests a day from the whole copy (`portals/engine.ts`). The daily search has its own limits (`agent/limits.ts`, `agent/runs.ts`).

## Scoring

Jobs' Score, New application's score and the daily search go through `src/lib/scoring`. The user's AI model answers typed questions about one posting and one profile (`questions.ts`), or the basic match does it in code while there's no AI provider (`basic.ts`). hunt adds six factors up with fixed weights and caps (`factors.ts`, `src/lib/fit.ts`). Names, contact details, references and links are never sent. A posting keeps a score per profile.

## Daily search

`src/lib/agent`, the `/agent` screen and Settings → Daily search: up to five saved searches per user, run once a day at the hour they choose in their time zone. It scores what's new, and can prepare drafts that wait for review. It never applies.

- `run.ts` scans, one at a time per user (`scan-lock.ts`); `draft.ts` writes one draft.
- `runs.ts` is the ledger of source requests: at most 10 to each source per user in any 24 hours. A run waits until all of it fits.
- `schedule.ts` checks every 15 minutes; `src/lib/notices.ts` mails what a scheduled run found.

## Safety check

`src/lib/safety/`: `rules.ts` reads a posting's wording and links, in English and French, with no AI. To add a sign, add its cue and a case to `rules.test.ts` for a scam that has it and a real posting that mustn't trip it. No wording may call a posting or an employer safe. `employer.ts` reads the employer's website (robots.txt first, stopping at 403 or 429) and `rdap.ts` asks when the web address was registered.

## Applying and the record

hunt never sends an application. **Ready to send** (`/apply`) goes through approved drafts one at a time; what the user says they did is kept in `ApplicationEvent` (`src/lib/application-events.ts`). Only call `applyStatusChange` for something the user did or confirmed, and no wording may say hunt sent an application.

`src/lib/apply-way.ts` works out whether a posting asks for an email or its own page; an email opens in the user's mail app. `still-open.ts` asks the posting's page once, after robots.txt, whether it has closed. `link-only.ts` and `posting-sources.ts` read a pasted link; a site that refuses programs is named and never worked around.

## Email from hunt

`src/lib/server-mail.ts` sends through `HUNT_SMTP_URL`: password links, new jobs and follow-up reminders (`notices.ts`). Without it nothing is sent. Links use `DOSSIER_PUBLIC_URL`, never a request's host.

## Writing style

`src/lib/writing/`: `packs.ts` holds each language's sign-offs, conventions and stock phrases; `polish.ts` tidies typography without changing words; `check-style.ts` marks what reads as generic. To add a phrase, add it to the pack with its `instead`, and a test case either way. Swahili and Kinyarwanda carry conventions only until a native speaker reviews fixed phrases.

## Your data

Settings → Your data exports one user's data as a JSON file and imports it, replacing what that account holds; ids are made anew (`src/lib/import-ids.ts`). Imports are capped at 10 MB (`src/lib/import-limits.ts`); to raise it, also raise Next.js's `experimental.proxyClientMaxBodySize` and any reverse proxy's limit.

## Phones

hunt works from 360 px wide. Below `lg` the sidebar is a menu opened from a bottom tab bar. Render phone-only controls behind `useMediaQuery`, not CSS, so there's one copy in the DOM. `public/sw.js` caches only the offline page: never let it cache pages or API answers.

## Tests and checks

Run only what your change can reach:

```bash
scripts/check-fast.sh         # types, lint on changed files, the unit tests they reach
scripts/e2e.sh --affected     # the browser tests they reach
```

For everything, when you want it: `docker/bin/yarn check:full`, then `scripts/e2e.sh`.

`*.test.ts` runs in Node, `*.test.tsx` in jsdom, and `*.db.test.ts` against Postgres: `dossier_test` (or `TEST_DATABASE_URL`), one copy per worker. They refuse a database whose name doesn't end in `_test`. `resetDatabase()` (`src/test/db.ts`) leaves one account and profile; run code under `runAs(TEST_USER_ID, …)`. Tests use half the processors; `HUNT_TEST_WORKERS=100%` uses all ([measured times](docs/dev/test-timings.md)).

CI (`.github/workflows/ci.yml`) runs on pushes to `main`, pull requests and version tags, except for document-only changes.

### Only the tests a change can reach

`scripts/affected.mjs` picks them and writes why on the run's summary page. Unit and database tests are those the changed files reach through imports. Browser specs are those that visit a screen made of a changed file, listed in `e2e/routes.json`, plus the `@smoke` tests of the rest. A version tag is compared with the release before it, and a commit that only raises the version runs none. Everything runs by hand (Run workflow), and when the change touches what all tests are built on.

`e2e/routes.json` is recorded, not written by hand: run `scripts/e2e.sh --record` after adding a spec, or when a run says it's out of date.

### End-to-end tests

[Playwright](https://playwright.dev) tests in `e2e/` run against a production build with their own database (its name ends in `_e2e`), a fake AI server (`e2e/fake-ai.mts`) and fake job sources (`e2e/fake-jobs.mts`, reached through `DOSSIER_JOBS_TEST_BASE_URL`). No real service is asked. `e2e/accessibility.spec.ts` checks every screen with axe, and `phone.spec.ts` runs on a phone's screen.

```bash
scripts/e2e.sh                       # everything, in three runs side by side
scripts/e2e.sh --shards 1            # one test at a time
scripts/e2e.sh --smoke               # the @smoke set
scripts/e2e.sh e2e/phone.spec.ts     # just these
scripts/e2e.sh --affected            # what your change can reach
```

It builds only when the sources changed since its last build.

## The production image

The `Dockerfile`'s last stage holds the standalone server, Chromium for PDFs and Prisma's CLI, runs as `node`, and starts with `docker/start.sh`: migrations, seed, server. `HUNT_NO_BROWSER=1 ./hunt.sh` builds and tries it beside the development stack.

The base image is pinned by digest, so security fixes arrive only when you change it. `image.yml` scans each build and refuses a tag for a fixable high or critical vulnerability. Then, or about monthly, take the new digest:

```bash
curl -sI -H "Authorization: Bearer $(curl -s 'https://auth.docker.io/token?service=registry.docker.io&scope=repository:library/node:pull' | jq -r .token)" \
  -H 'Accept: application/vnd.oci.image.index.v1+json' \
  https://registry-1.docker.io/v2/library/node/manifests/24-trixie-slim | grep -i docker-content-digest
```

Put it in the `Dockerfile`'s first `FROM` and run `scripts/e2e.sh`. **Image scan** (Actions, by hand) scans `:latest` again.

## Releasing

Set the version in `package.json`, write `docs/releases/v<version>.md`, commit both, then tag and push:

```bash
git tag -a v2.1.0 -m "hunt 2.1.0"
git push origin v2.1.0
```

`image.yml` publishes the image once CI passed for the tag, and `release-notes.yml` makes the GitHub release from the notes file. A later change to the notes file, pushed to `main`, updates the release.

## Reset

```bash
docker compose down -v   # deletes the development database and node_modules volumes
```
