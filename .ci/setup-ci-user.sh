#!/bin/sh
# Runs devize's CI checks as their own macOS account, devize-ci, instead of as
# you (docs/adr/0064). The PR gate itself stays yours: it reads GitHub and posts
# ci-cd/gate with your gh login. Only the checks, which run the code of each PR,
# move to an account that cannot read your files, keys or tokens.
#
#   sh .ci/setup-ci-user.sh
#
# Run it after .ci/setup-mac.sh, from a checkout of devize, as the same account.
# It asks for your password for sudo. Running it again is safe, and
# .ci/setup-mac.sh runs it again for a new Bun once the account exists.
set -eu

CI_USER=${CI_USER:-devize-ci}
CI_HOME=/Users/$CI_USER

say() { printf '%s\n' "$*"; }
fail() {
  printf 'setup-ci-user: %s\n' "$*" >&2
  exit 1
}

[ "$(uname -s)" = Darwin ] || fail "this script sets up a Mac"
[ "$(id -u)" != 0 ] || fail "run it as your own account, not with sudo: it asks for sudo where it needs it"
root=$(git rev-parse --show-toplevel 2>/dev/null) || fail "run it from a checkout of devize"
cd "$root"
key=$HOME/.ssh/heavy_ed25519
[ -f "$key.pub" ] || fail "no $key.pub: run sh .ci/setup-mac.sh first"
command -v heavy >/dev/null 2>&1 || PATH="$HOME/.local/bin:$PATH"
command -v heavy >/dev/null 2>&1 || fail "heavy is not installed: run sh .ci/setup-mac.sh first"
brew_bin=
for candidate in /opt/homebrew/bin /usr/local/bin; do
  if [ -x "$candidate/brew" ]; then
    brew_bin=$candidate
    break
  fi
done
[ -n "$brew_bin" ] || fail "install Homebrew first: https://brew.sh"

# The account: standard (no admin), hidden from the login window, with a
# random password nobody keeps. It signs in only over SSH, with heavy's key.
if ! dscl . -read "/Users/$CI_USER" >/dev/null 2>&1; then
  say "Creating the macOS account $CI_USER (standard, hidden)"
  password=$(openssl rand -base64 32)
  sudo sysadminctl -addUser "$CI_USER" -fullName "Devize CI" -shell /bin/zsh -home "$CI_HOME" -password "$password" >/dev/null 2>&1 ||
    fail "sysadminctl could not create $CI_USER"
  unset password
  sudo createhomedir -c -u "$CI_USER" >/dev/null 2>&1 || true
  sudo dscl . -create "/Users/$CI_USER" IsHidden 1
fi
[ -d "$CI_HOME" ] || fail "$CI_USER has no home folder at $CI_HOME"

# Remote Login limited to some accounts lets in the members of com.apple.access_ssh.
if dscl . -read /Groups/com.apple.access_ssh >/dev/null 2>&1 &&
  ! dseditgroup -o checkmember -m "$CI_USER" com.apple.access_ssh >/dev/null 2>&1; then
  sudo dseditgroup -o edit -a "$CI_USER" -t user com.apple.access_ssh
fi

as_ci() { sudo -u "$CI_USER" -H sh -c "$1"; }

# Heavy's key may sign in as the account, only from this Mac.
pub=$(cat "$key.pub")
as_ci 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys'
if ! sudo grep -qsF "$pub" "$CI_HOME/.ssh/authorized_keys"; then
  printf 'from="127.0.0.1,::1" %s\n' "$pub" | sudo -u "$CI_USER" -H sh -c 'cat >>~/.ssh/authorized_keys'
fi

# Homebrew's rsync and Git first for commands that come in over SSH, as for you.
if ! sudo grep -qs 'heavy (CI)' "$CI_HOME/.zshenv"; then
  sudo -u "$CI_USER" -H sh -c 'cat >>~/.zshenv' <<EOF
# heavy (CI): Homebrew's rsync and Git for commands that come in over SSH (devize .ci/setup-ci-user.sh)
case ":\$PATH:" in *":$brew_bin:"*) ;; *) PATH="$brew_bin:\$PATH" ;; esac
EOF
fi

# Every Bun heavy's runner has for you, where it looks for it in this account:
# copies of the ones .ci/setup-mac.sh (or another project's run) downloaded and
# checked. Each served repository pins its own, so copy them all, with the
# bunx link that the release zip leaves out. Devize's own must be among them.
bun_version=$(sed -n 's/.*"packageManager": *"bun@\([0-9][0-9.]*\)".*/\1/p' package.json)
[ -n "$bun_version" ] || fail "package.json names no Bun version in packageManager"
own_store=$HOME/compute-router.noindex/bun
[ -x "$own_store/v$bun_version/bin/bun" ] || fail "no Bun $bun_version at $own_store/v$bun_version/bin/bun: run sh .ci/setup-mac.sh first"
for own_bun in "$own_store"/v*/bin/bun; do
  [ -x "$own_bun" ] || continue
  version_dir=$(basename "$(dirname "$(dirname "$own_bun")")")
  ci_bin=$CI_HOME/compute-router.noindex/bun/$version_dir/bin
  if ! sudo test -x "$ci_bin/bun"; then
    as_ci "mkdir -p ~/compute-router.noindex/bun/$version_dir/bin"
    sudo install -o "$CI_USER" -m 0755 "$own_bun" "$ci_bin/bun"
  fi
  as_ci "ln -sf bun ~/compute-router.noindex/bun/$version_dir/bin/bunx"
  say "Bun for $CI_USER: $(sudo -u "$CI_USER" -H "$ci_bin/bun" --version)"
done

ssh -o BatchMode=yes -o ConnectTimeout=10 "$CI_USER@localhost" true 2>/dev/null ||
  fail "ssh $CI_USER@localhost does not answer: in System Settings > General > Sharing > Remote Login, allow $CI_USER (or All users), then run this again"

# Heavy's host "local" becomes this account. The gate keeps running as you.
heavy host add local "$CI_USER@localhost" --replace
# So does "local-browser", where the e2e checks run, when this Mac offers one.
# Playwright downloads its own Chromium into the account on the first run.
browser_host=no
if grep -qs '"local-browser"' "$HOME/.config/compute/system.json"; then
  heavy host add local-browser "$CI_USER@localhost" --offers browser --replace
  browser_host=yes
fi

say ""
say "CI checks now run as $CI_USER. heavy where true names the host they go to."
say "To go back: heavy host add local localhost --replace"
[ "$browser_host" = no ] || say "             heavy host add local-browser localhost --offers browser --replace"
