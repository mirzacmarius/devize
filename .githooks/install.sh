#!/bin/sh
# Points Git at .githooks for this checkout (package.json's prepare script).
# It does nothing outside a Git checkout of this repository, as in the CI copies.
top=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
[ "$top" = "$(pwd -P)" ] || exit 0
[ "$(git config core.hooksPath)" = .githooks ] || git config core.hooksPath .githooks
