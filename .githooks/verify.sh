#!/bin/sh
# The gate's checks on what a push changes, for hk.pkl's pre-push hook
# (ADR 0071): lint, format, types, and the tests the change can reach. Every
# check runs, and every failure is listed at the end.
#
#   sh .githooks/verify.sh [base]      base: what the push is compared with
#                                    (default: origin/main)
#
# A change to one of the files below can change any test's result, so it
# runs every test; otherwise `bun test --changed` runs the test files that
# import a changed file. The gate on the Mac runs every test either way.
set -u
base=${1:-origin/main}
everything='package.json bun.lock bunfig.toml test.preload.ts tsconfig*.json */package.json */*/package.json tooling/* .ci/* .githooks/* hk.pkl'

failed=
step() {
  name=$1
  shift
  start=$(date +%s)
  if "$@"; then
    echo "verify: $name passed in $(($(date +%s) - start)) s" >&2
  else
    echo "verify: $name FAILED" >&2
    failed="$failed $name"
  fi
}

step lint bun run --silent lint
step format bun run --silent format:check
step typecheck bun check

changed=$(git diff --name-only "$(git merge-base "$base" HEAD 2>/dev/null || echo "$base")" 2>/dev/null) || changed=
all=
for path in $changed; do
  for pattern in $everything; do
    # shellcheck disable=SC2254 # the patterns are globs on purpose
    case $path in $pattern) all=$path ;; esac
  done
done
if [ -n "$all" ] || [ -z "$changed" ]; then
  [ -n "$all" ] && echo "verify: $all changed, so every test runs" >&2
  step test bun test --parallel
else
  step test bun test --parallel --changed="$base"
fi

if [ -n "$failed" ]; then
  echo "verify: failed:$failed" >&2
  exit 1
fi
