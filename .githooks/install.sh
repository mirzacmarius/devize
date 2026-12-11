#!/bin/sh
# Installs the pinned hk and turns on the Git hooks of hk.pkl (ADR 0071).
# `bun install` runs it (package.json's prepare script). It does nothing
# outside a Git checkout, as in the CI copies, and never fails the install:
# without hk it says so and the hooks stay off.
set -u
version=2.16.0
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
[ "$root" = "$(pwd -P)" ] || exit 0

# SHA-256 of each release file, taken when the version was pinned.
case "$(uname -s)-$(uname -m)" in
Darwin-arm64) target=aarch64-apple-darwin sum=490bf2fe9746f50843066825d7b3e0d0cd66b7d9f84d3bcba74fb3d66e271aaf ;;
Linux-x86_64) target=x86_64-unknown-linux-gnu sum=d6c0cc24138dadf16ac63f815316db3a7d596868f49b6ac11cde2f7c9add1a33 ;;
Linux-aarch64) target=aarch64-unknown-linux-gnu sum=9085cf9a8eaaf9b29044490c61f496042fda8d154520c738e169d98b1f04bdd1 ;;
*)
  echo "hk: no release for $(uname -sm), so the Git hooks are off here" >&2
  exit 0
  ;;
esac

# In the repository's Git directory, which every worktree shares, so the hooks
# keep working when the worktree that installed them is deleted.
common=$(git rev-parse --path-format=absolute --git-common-dir) || exit 0
dir=$common/hk/$version
if [ ! -x "$dir/hk" ]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  url=https://github.com/jdx/hk/releases/download/v$version/hk-$target.tar.gz
  if ! curl -fsSL -o "$tmp/hk.tar.gz" "$url"; then
    echo "hk: could not download $url, so the Git hooks are off until the next bun install" >&2
    exit 0
  fi
  if ! echo "$sum  $tmp/hk.tar.gz" | shasum -a 256 -c - >/dev/null 2>&1; then
    echo "hk: $url does not match its pinned SHA-256; not installed" >&2
    exit 0
  fi
  tar -xzf "$tmp/hk.tar.gz" -C "$tmp" hk && mkdir -p "$dir" && mv "$tmp/hk" "$dir/hk" || exit 0
fi

# The hooks before hk (ADR 0067) lived in .githooks.
if [ "$(git config core.hooksPath)" = .githooks ]; then git config --unset core.hooksPath; fi
# Script shims in .git/hooks that find hk in $dir, whatever the Git version
# (Git 2.54's config hooks would need hk on the PATH).
out=$("$dir/hk" install --legacy 2>&1) || printf 'hk: hk install failed, so the Git hooks are off:\n%s\n' "$out" >&2
