#!/bin/sh
# The everyday check, in under two minutes: types, lint on the files you
# changed, and only the tests those files reach. Run it from your machine
# (it asks git what changed, and the app container has no git):
#
#   scripts/check-fast.sh           what differs from the last commit
#   scripts/check-fast.sh main      what differs from main
#
# Before a release, run everything: `docker/bin/yarn check:full`, then
# `scripts/e2e.sh`.
set -eu

cd "$(dirname "$0")/.."

since="${1:-HEAD}"
# Changed and new files that still exist, one per line.
files=$( { git diff --name-only --diff-filter=d "$since" --; git ls-files --others --exclude-standard; } | sort -u)
code=$(printf '%s\n' "$files" | grep -E '\.(ts|tsx|mts|mjs|js)$' | grep -v '^desktop/' || true)

docker/bin/yarn typecheck

if [ -z "$code" ]; then
  echo "No changed code to lint or test."
  exit 0
fi

# shellcheck disable=SC2086 # one argument per file; the paths have no spaces
docker/bin/yarn eslint $code

sources=$(printf '%s\n' "$code" | grep -E '^src/' || true)
if [ -n "$sources" ]; then
  # shellcheck disable=SC2086
  docker/bin/yarn vitest related --run $sources
fi
