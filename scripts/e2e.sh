#!/bin/sh
# The end-to-end tests, quickly (DEVELOPMENT.md → "Tests and checks").
#
#   scripts/e2e.sh                      every test, in 3 runs side by side
#   scripts/e2e.sh --shards 1           one run, as `yarn test:e2e` does
#   scripts/e2e.sh --smoke              the short set tagged @smoke
#   scripts/e2e.sh e2e/phone.spec.ts    only these specs (one run)
#   scripts/e2e.sh --affected [ref]     only the specs your change can reach (what
#                                       differs from the last commit, or from ref),
#                                       and the smoke set of the rest
#   scripts/e2e.sh --record             every test, and write down which screens
#                                       each spec visits (e2e/routes.json)
#
# It builds only when the sources changed since its last build: the build is
# kept in a Docker volume of its own (hunt-e2e-next), apart from the dev
# server's. Each run side by side has its own database, server and ports
# (E2E_SHARD in e2e/support.ts), and takes its share of the spec files.
set -eu

cd "$(dirname "$0")/.."

tty=""
[ -t 0 ] && [ -t 1 ] || tty="-T"

# Which specs a change can reach is worked out here, where git is (scripts/affected.mjs).
if [ "${1:-}" = "--affected" ]; then
  command -v node > /dev/null || { echo "scripts/e2e.sh --affected needs Node on this machine. Run scripts/e2e.sh for everything." >&2; exit 2; }
  answer=$(node scripts/affected.mjs specs "${2:-HEAD}")
  case "$answer" in
    none) echo "e2e: nothing the browser tests cover has changed."; exit 0 ;;
    all) set -- ;;
    *)
      mkdir -p test-results
      printf '%s\n' "$answer" | sed -n 2p > test-results/smoke-rest.txt
      # shellcheck disable=SC2046 # one argument per spec file; the paths have no spaces
      set -- --smoke-rest test-results/smoke-rest.txt $(printf '%s\n' "$answer" | sed -n 1p)
      ;;
  esac
fi

exec docker compose run --rm $tty -v hunt-e2e-next:/app/.next app sh scripts/e2e-in-container.sh "$@"
