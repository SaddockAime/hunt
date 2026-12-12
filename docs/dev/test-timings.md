# How long the tests take

Measured on the development PC (12 processor threads, 22 GB of memory), inside the development container, on 12 and 13 December 2026. The commands are in [DEVELOPMENT.md](../../DEVELOPMENT.md#tests-and-checks).

## Unit and database tests (Vitest)

| | Before | After |
|---|---|---|
| All tests, without coverage | 357 s | not measured again |
| All tests with coverage | not measured (10 to 15 minutes estimated) | 194 s |
| `yarn check:full` (lint, type-check, knip, all tests with coverage) | no such command | 234 s |
| Tests | 3,223 | 3,292 |

Before, the 99 database test files ran one at a time and took 219 s of the 357 s. Now each test worker has its own copy of the test database (`src/test/db-global-setup.ts`), so they run side by side, on half the processors by default.

The five slowest files before the change: `data-import.db.test.ts` (22 s), `agent/run.db.test.ts` (21 s), `application-view.test.tsx` (20 s), `applications/[id]/actions.db.test.ts` (13 s), `new-application.test.tsx` (12 s).

## Browser tests (Playwright)

| | Before | After |
|---|---|---|
| Build | 4 to 5 minutes, on every run | 39 s after a change; skipped when the sources haven't changed |
| All tests | 10.6 to 12 minutes, one at a time | 6 min 54 s, in three runs side by side |
| Tests | 261 to 263 | 269 (267 run, 2 skipped) |
| A few spec files by name | the whole build first | 41 to 55 s for 23 to 28 tests |

What changed: the build is kept between runs and skips its second type-check; `resetData()` restores a copy of the demo data kept in the database instead of starting the seed program each time; and `scripts/e2e.sh` runs three Playwright runs side by side, each with its own server, database and ports.

The three runs took 6.9, 6.3 and 6.0 minutes. With three servers and three browsers on one machine, a test can need a second try, so the side-by-side runs allow one retry and report such a test as flaky. The last full run needed none.

## Against the budgets

| Run | Budget | Result |
|---|---|---|
| Everyday check (`scripts/check-fast.sh`) | under 2 minutes | 2 min 23 s with 98 changed source files (249 of 393 test files reached): missed for a change this large; a small change reaches far fewer tests |
| Smoke browser tests (`scripts/e2e.sh --smoke`) | about a minute | 2 min 0 s (29 tests, build up to date): missed |
| Full unit and database tests with coverage | under 4 minutes | 3 min 54 s (`check:full`, everything included): met |
| Full browser tests, build included | under 7 minutes | about 7 min 35 s (39 s build + 6 min 54 s): missed |
| Full browser tests, on a rerun | under 5 minutes | 6 min 54 s: missed |
| GitHub Actions, wall time per push | under 12 minutes (from about 35) | known after the first push |
