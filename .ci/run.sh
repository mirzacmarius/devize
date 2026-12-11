#!/bin/sh
# Runs one check of .ci/factory.json on a CI Mac: installs the dependencies,
# then runs each `bun run` script named in the arguments (ADR 0072).
#
#   sh .ci/run.sh lint format:check typecheck
#   sh .ci/run.sh build --filter=@devize/app --filter=@devize/web
#
# An argument that starts with - belongs to the script before it.
#
# Every script runs, even after one fails, and the check ends with a table of
# what each took and the list of every failure. A script also fails when it
# spends more CPU time than its budget below: CPU time, not the wall clock,
# because the Macs run other repositories' jobs too and a change should not go
# red because the host was busy. The wall clock is shown next to the target
# of the CI plan.
#
# Heavy gives every check a fresh copy of the tree, so Turbo would start with
# an empty cache each time. TURBO_CACHE_DIR points every check at one cache
# outside the copies, so the build replays what an unchanged
# package already passed. Turbo keys an entry on the package's files, its
# dependencies and the env of turbo.json, so a hit is the result those inputs
# gave. Entries unused for a week are deleted first; the cache keeps no
# limit of its own. CI_TURBO_CACHE moves it, and CI_TURBO_CACHE=off turns it
# off for one run.
set -u

# script: CPU seconds it may spend, wall-clock target in seconds. The budgets
# are about twice what the slower Mac spent on main; raise one only in its own
# pull request, with the reason.
budget() {
  case $1 in
  install) echo 60 15 ;;
  lint) echo 60 1 ;;
  format:check) echo 30 1 ;;
  typecheck) echo 400 5 ;;
  test) echo 900 30 ;;
  build) echo 900 35 ;;
  *) echo - - ;;
  esac
}

cache=${CI_TURBO_CACHE:-$HOME/.cache/devize-ci/turbo}
if [ "$cache" != off ]; then
  mkdir -p "$cache"
  find "$cache" -type f -mtime +7 -exec rm -f {} + 2>/dev/null || true
  TURBO_CACHE_DIR=$cache
  export TURBO_CACHE_DIR
fi
TURBO_TELEMETRY_DISABLED=1
export TURBO_TELEMETRY_DISABLED

clock=$(mktemp)
trap 'rm -f "$clock"' EXIT
now() { perl -MTime::HiRes=time -e 'printf "%.2f\n", time' 2>/dev/null || date +%s; }
# User + system time of every child the shell has waited for, and theirs,
# from the `times` that the caller wrote to $clock: `times` has to run in this
# shell, not in a $(…) subshell, which has no children of its own.
cpu() {
  tail -n 1 "$clock" | awk '{ split($1, u, /[ms]/); split($2, s, /[ms]/); printf "%.2f\n", u[1] * 60 + u[2] + s[1] * 60 + s[2] }'
}

rows=
failed=
# above A B: whether the number A is greater than B.
above() { awk -v a="$1" -v b="$2" 'BEGIN { exit !(a + 0 > b + 0) }'; }
# timed NAME COMMAND...: runs the command, adds its row to the table, and
# adds it to the failures when it fails or passes its CPU budget.
timed() {
  name=$1
  shift
  echo "[ci] $*"
  times >"$clock"
  c0=$(cpu)
  w0=$(now)
  "$@"
  code=$?
  w1=$(now)
  times >"$clock"
  c1=$(cpu)
  # shellcheck disable=SC2046 # two words on purpose
  set -- $(budget "$name")
  limit=$1
  target=$2
  wall=$(awk -v a="$w0" -v b="$w1" 'BEGIN { printf "%.1f", b - a }')
  used=$(awk -v a="$c0" -v b="$c1" 'BEGIN { printf "%.1f", b - a }')
  if [ "$code" -ne 0 ]; then
    note="exit $code"
    failed="$failed $name"
  elif [ "$limit" != - ] && above "$used" "$limit"; then
    note="over its CPU budget"
    failed="$failed $name"
  elif [ "$target" != - ] && above "$wall" "$target"; then
    note="slower than the target"
  else
    note=ok
  fi
  [ "$limit" = - ] || limit="$limit s"
  [ "$target" = - ] || target="$target s"
  rows="$rows
$(printf '%-14s %7s s %7s s %7s %7s   %s' "$name" "$wall" "$used" "$limit" "$target" "$note")"
}

timed install bun install --frozen-lockfile
case $failed in
*install*)
  echo "[ci] the install failed, so nothing else ran" >&2
  exit 1
  ;;
esac

run() { timed "$1" bun run "$@"; }

# Group the arguments into scripts: a name, then the flags that follow it.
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
# shellcheck disable=SC2086
[ -z "$script" ] || run $script

echo
echo "[ci] script            wall       CPU  budget  target   (the CPU budget is enforced; $(uname -n), $(getconf _NPROCESSORS_ONLN) CPUs, load $(uptime | sed 's/.*load averages*: *//'))"
printf '%s\n' "$rows" | sed '/^$/d; s/^/[ci] /'
if [ -n "$failed" ]; then
  echo "[ci] failed:$failed" >&2
  exit 1
fi
