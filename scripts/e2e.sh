#!/bin/sh
# The end-to-end tests, quickly (DEVELOPMENT.md → "Tests and checks").
#
#   scripts/e2e.sh                      every test, in 3 runs side by side
#   scripts/e2e.sh --shards 1           one run, as `yarn test:e2e` does
#   scripts/e2e.sh --smoke              the short set tagged @smoke
#   scripts/e2e.sh e2e/phone.spec.ts    only these specs (one run)
#
# It builds only when the sources changed since its last build: the build is
# kept in a Docker volume of its own (hunt-e2e-next), apart from the dev
# server's. Each run side by side has its own database, server and ports
# (E2E_SHARD in e2e/support.ts), and takes its share of the spec files.
set -eu

cd "$(dirname "$0")/.."

tty=""
[ -t 0 ] && [ -t 1 ] || tty="-T"

exec docker compose run --rm $tty -v hunt-e2e-next:/app/.next app sh scripts/e2e-in-container.sh "$@"
