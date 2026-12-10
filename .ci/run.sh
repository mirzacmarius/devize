#!/bin/sh
# Runs one check of .ci/factory.json on the CI Mac: installs the dependencies,
# then runs each `bun run` script named in the arguments, in order.
#
#   sh .ci/run.sh lint format:check
#   sh .ci/run.sh build --filter=@devize/app --filter=@devize/web
#
# An argument that starts with - belongs to the script before it.
#
# Heavy gives every check a fresh copy of the tree, so Turbo would start with
# an empty cache each time. TURBO_CACHE_DIR points every check at one cache
# outside the copies, so typecheck, lint and build replay what an unchanged
# package already passed. Turbo keys an entry on the package's files, its
# dependencies and the env of turbo.json, so a hit is the result those inputs
# gave. Entries unused for a week are deleted first; the cache keeps no
# limit of its own. CI_TURBO_CACHE moves it, and CI_TURBO_CACHE=off turns it
# off for one run.
set -eu

cache=${CI_TURBO_CACHE:-$HOME/.cache/devize-ci/turbo}
if [ "$cache" != off ]; then
  mkdir -p "$cache"
  find "$cache" -type f -mtime +7 -exec rm -f {} + 2>/dev/null || true
  TURBO_CACHE_DIR=$cache
  export TURBO_CACHE_DIR
fi
TURBO_TELEMETRY_DISABLED=1
export TURBO_TELEMETRY_DISABLED

bun install --frozen-lockfile

# Group the arguments into scripts: a name, then the flags that follow it.
run() {
  echo "[ci] bun run $*"
  bun run "$@"
}
script=
for arg in "$@"; do
  case $arg in
  -*) script="$script $arg" ;;
  *)
    if [ -n "$script" ]; then
      # shellcheck disable=SC2086 # the flags are split on purpose
      run $script
    fi
    script=$arg
    ;;
  esac
done
[ -z "$script" ] || run $script
