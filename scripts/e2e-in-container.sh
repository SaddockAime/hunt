#!/bin/sh
# Inside the app container; started by scripts/e2e.sh. See there.
set -eu

shards=""
smoke=""
while [ $# -gt 0 ]; do
  case "$1" in
    --shards) shards="$2"; shift 2 ;;
    --smoke) smoke=1; shift ;;
    *) break ;;
  esac
done
# Named specs or the smoke set are short: one run. Everything: three.
if [ -z "$shards" ]; then
  if [ $# -gt 0 ] || [ -n "$smoke" ]; then shards=1; else shards=3; fi
fi
[ -n "$smoke" ] && set -- --grep @smoke "$@"

# What a build is made from. The same sources as last time: the same build.
sources() {
  { find src prisma public -type f -not -name '*.test.ts' -not -name '*.test.tsx' -print0 | sort -z | xargs -0 sha1sum
    sha1sum package.json yarn.lock next.config.ts tsconfig.json postcss.config.mjs 2>/dev/null
  } | sha1sum | cut -d' ' -f1
}

now=$(sources)
if [ -f .next/standalone/server.js ] && [ "$(cat .next/e2e-sources 2>/dev/null)" = "$now" ]; then
  echo "e2e: the build is up to date."
else
  echo "e2e: building…"
  started=$(date +%s)
  rm -f .next/e2e-sources
  # The types are checked by `yarn typecheck`, in check:fast and check:full.
  HUNT_SKIP_BUILD_TYPECHECK=1 yarn build > /tmp/e2e-build.log 2>&1 || { tail -60 /tmp/e2e-build.log; exit 1; }
  echo "$now" > .next/e2e-sources
  echo "e2e: built in $(( $(date +%s) - started )) s."
fi

started=$(date +%s)
if [ "$shards" -le 1 ]; then
  status=0
  yarn playwright test "$@" || status=$?
  echo "e2e: tests took $(( $(date +%s) - started )) s."
  exit $status
fi

mkdir -p test-results
pids=""
i=1
while [ "$i" -le "$shards" ]; do
  E2E_SHARD=$i yarn playwright test --shard="$i/$shards" --reporter=line "$@" > "test-results/e2e-run-$i.log" 2>&1 &
  pids="$pids $!"
  i=$((i + 1))
done

status=0
i=1
for pid in $pids; do
  wait "$pid" || status=1
  # Each run's last lines: how many passed, and what failed.
  echo "── run $i of $shards ──"
  sed 's/\x1b\[[0-9;]*m//g' "test-results/e2e-run-$i.log" | grep -E '^ +[0-9]+ (passed|failed|flaky|skipped|did not run)|^ +\[(chromium|phone|setup)\] › |Error: .*(EADDRINUSE|webServer)' | sort -u | tail -40
  i=$((i + 1))
done
echo "e2e: tests took $(( $(date +%s) - started )) s. Full output: test-results/e2e-run-*.log"
exit $status
