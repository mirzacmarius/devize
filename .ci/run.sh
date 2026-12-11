#!/bin/sh
# Runs one check of .ci/factory.json on a CI Mac: tooling/ci/check.ts installs
# the dependencies, runs each `bun run` script named in the arguments, and
# fails the check when a script fails or passes its CPU budget (ADR 0072).
#
#   sh .ci/run.sh lint format:check typecheck
#   sh .ci/run.sh build --filter=@devize/app --filter=@devize/web
exec bun tooling/ci/check.ts "$@"
