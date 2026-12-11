#!/bin/sh
# Makes this Mac devize's CI machine (docs/adr/0053): heavy runs the checks of
# .ci/factory.json on every open PR into main and posts the ci-cd/gate status.
#
#   sh .ci/setup-mac.sh
#
# Run it from a checkout of devize, as the account whose `gh` login pushes the
# PRs. It needs Homebrew, the command line tools and Remote Login (System
# Settings > General > Sharing). Running it again is safe, and needed after
# package.json's packageManager moves to another Bun: heavy runs only the exact
# Bun that the repository names. It puts that Bun on heavy's other machines too
# (`heavy host add`), so have them switched on.
set -eu

# The heavy version these checks were tried with: Marius's private copy of
# pnkfluffy/heavy (docs/adr/0065), which gh's login fetches. Heavy is v0: move
# this on purpose, in a PR, then run the script again.
HEAVY_REPO=https://github.com/mirzacmarius/heavy.git
HEAVY_REF=5e67758021fdfd7d03cd99a590761735e0b16cc6
HEAVY_SRC=${HEAVY_SRC:-$HOME/.local/share/heavy}
LABEL=heavy.pr-gate
DASH_LABEL=heavy.dashboard

say() { printf '%s\n' "$*"; }
fail() {
  printf 'setup-mac: %s\n' "$*" >&2
  exit 1
}

[ "$(uname -s)" = Darwin ] || fail "this script sets up a Mac"
root=$(git rev-parse --show-toplevel 2>/dev/null) || fail "run it from a checkout of devize"
cd "$root"
# Heavy enrolls the repository only from a tree that has the gate's file.
[ -f .ci/factory.json ] || fail "this checkout has no .ci/factory.json: run it from an up-to-date checkout of main"

# Tools: Homebrew's rsync (macOS's is too old), Git and gh; Apple's python3.
brew=
for candidate in /opt/homebrew/bin/brew /usr/local/bin/brew; do
  if [ -x "$candidate" ]; then
    brew=$candidate
    break
  fi
done
[ -n "$brew" ] || fail "install Homebrew first: https://brew.sh"
brew_bin=$(dirname "$brew")
for formula in rsync git gh; do
  "$brew" list --formula "$formula" >/dev/null 2>&1 || "$brew" install "$formula"
done
xcode-select -p >/dev/null 2>&1 || fail "install the command line tools first: xcode-select --install"
PATH="$HOME/.local/bin:$brew_bin:$PATH"
export PATH

login=$(gh api user --jq .login 2>/dev/null) || fail "sign in to GitHub first: gh auth login"
gh auth setup-git
say "gh login: $login"

# Heavy reaches this Mac over SSH too, so commands that come in over SSH need
# Homebrew's tools first. zsh reads ~/.zshenv for them.
case $(dscl . -read "/Users/$(id -un)" UserShell 2>/dev/null) in
*/zsh) ;;
*) fail "the login shell is not zsh: put $brew_bin first on PATH for SSH commands yourself, then run this again" ;;
esac
if ! grep -qs 'heavy (CI)' "$HOME/.zshenv"; then
  cat >>"$HOME/.zshenv" <<EOF

# heavy (CI): Homebrew's rsync and Git for commands that come in over SSH (devize .ci/setup-mac.sh)
case ":\$PATH:" in *":$brew_bin:"*) ;; *) PATH="$brew_bin:\$PATH" ;; esac
EOF
fi

# A key of its own, accepted only from this Mac.
mkdir -p "$HOME/.ssh"
chmod 700 "$HOME/.ssh"
key=$HOME/.ssh/heavy_ed25519
[ -f "$key" ] || ssh-keygen -q -t ed25519 -N '' -C "heavy CI" -f "$key"
pub=$(cat "$key.pub")
if ! grep -qsF "$pub" "$HOME/.ssh/authorized_keys"; then
  printf 'from="127.0.0.1,::1" %s\n' "$pub" >>"$HOME/.ssh/authorized_keys"
fi
chmod 600 "$HOME/.ssh/authorized_keys"
if ! grep -qs 'heavy_ed25519' "$HOME/.ssh/config"; then
  config=$(cat "$HOME/.ssh/config" 2>/dev/null || true)
  {
    say "# heavy (CI) reaches this Mac over SSH with its own key (devize .ci/setup-mac.sh)"
    say "Host localhost"
    say "  IdentityFile ~/.ssh/heavy_ed25519"
    say "  IdentitiesOnly yes"
    say "# Everything below applies to every host, as it did before."
    say "Host *"
    [ -z "$config" ] || say "$config"
  } >"$HOME/.ssh/config"
fi
chmod 600 "$HOME/.ssh/config"
if ! ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 localhost true 2>/dev/null; then
  fail "ssh localhost does not answer: turn on Remote Login (System Settings > General > Sharing > Remote Login, only for your account), then run this again"
fi

# Heavy itself, at the pinned version.
if [ -d "$HEAVY_SRC/.git" ]; then
  git -C "$HEAVY_SRC" remote set-url origin "$HEAVY_REPO"
  git -C "$HEAVY_SRC" fetch -q origin
else
  mkdir -p "$(dirname "$HEAVY_SRC")"
  git clone -q "$HEAVY_REPO" "$HEAVY_SRC"
fi
git -C "$HEAVY_SRC" -c advice.detachedHead=false checkout -q "$HEAVY_REF"
mkdir -p "$HOME/.local/bin" "$HOME/.local/share/compute-router"
ln -sfn "$HEAVY_SRC/router/heavy.py" "$HOME/.local/bin/heavy"
# Heavy starts this after each job to delete the copies nobody used for hours.
ln -sfn "$HEAVY_SRC/router/cleanup.py" "$HOME/.local/share/compute-router/cleanup.py"
# With devize-ci (.ci/setup-ci-user.sh), the host is that account, set at the end.
ci_user=devize-ci
if dscl . -read "/Users/$ci_user" >/dev/null 2>&1; then
  ci_account=yes
else
  ci_account=no
  heavy host add
fi

# The exact Bun of package.json, where heavy's runner looks for it: on this Mac
# and, over SSH, on each other machine that heavy has.
bun_version=$(sed -n 's/.*"packageManager": *"bun@\([0-9][0-9.]*\)".*/\1/p' package.json)
[ -n "$bun_version" ] || fail "package.json names no Bun version in packageManager"
bun_installer() {
  cat <<'EOF'
set -eu
bun=$HOME/compute-router.noindex/bun/v$1/bin/bun
if [ ! -x "$bun" ]; then
  case $(uname -sm) in
  "Darwin arm64") asset=bun-darwin-aarch64 ;;
  "Darwin x86_64") asset=bun-darwin-x64 ;;
  *)
    echo "setup-mac: this script has no Bun for $(uname -sm)" >&2
    exit 1
    ;;
  esac
  release=https://github.com/oven-sh/bun/releases/download/bun-v$1
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL -o "$tmp/$asset.zip" "$release/$asset.zip"
  curl -fsSL -o "$tmp/SHASUMS256.txt" "$release/SHASUMS256.txt"
  (cd "$tmp" && grep " $asset.zip\$" SHASUMS256.txt | shasum -a 256 -c - >/dev/null) || {
    echo "setup-mac: Bun $1: the download does not match its checksum" >&2
    exit 1
  }
  unzip -q "$tmp/$asset.zip" -d "$tmp"
  mkdir -p "$(dirname "$bun")"
  install -m 0755 "$tmp/$asset/bun" "$bun"
fi
# The release zip has no bunx: link it, also where an earlier run left it out.
[ -e "$(dirname "$bun")/bunx" ] || ln -s bun "$(dirname "$bun")/bunx"
"$bun" --version
EOF
}
installed=$(bun_installer | sh -s -- "$bun_version")
say "Bun for heavy: $installed"
others=$(/usr/bin/python3 -c '
import json, os
with open(os.path.expanduser("~/.config/compute/system.json")) as file:
    hosts = json.load(file)["hosts"]
for name, host in hosts.items():
    address = host.get("ssh", name)
    if address != "localhost" and host.get("enabled", True):
        print(address)
')
without_bun=
for host in $others; do
  if installed=$(bun_installer | ssh -o BatchMode=yes -o ConnectTimeout=10 "$host" sh -s -- "$bun_version"); then
    say "Bun for heavy on $host: $installed"
  else
    without_bun="$without_bun $host"
  fi
done

# Enroll the repository: its ID, main, and the logins whose PRs the gate runs.
heavy project add

# Replace a launchd agent: launchd refuses a bootstrap ("5: Input/output
# error") while the old process is still exiting, and the gate lets the checks
# it started post before it exits, so wait for it to be gone first.
restart_agent() {
  launchctl bootout "gui/$(id -u)/$1" 2>/dev/null || true
  waited=0
  while launchctl print "gui/$(id -u)/$1" >/dev/null 2>&1 && [ "$waited" -lt 300 ]; do
    sleep 1
    waited=$((waited + 1))
  done
  tries=0
  until launchctl bootstrap "gui/$(id -u)" "$2"; do
    tries=$((tries + 1))
    [ "$tries" -lt 5 ] || return 1
    sleep 3
  done
}

# The gate: a launchd agent that checks the open PRs every 20 seconds, and the
# repository that was pushed to seconds after the push.
plist=$HOME/Library/LaunchAgents/$LABEL.plist
log=$HOME/Library/Logs/heavy-pr-gate.log
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat >"$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/python3</string>
    <string>-B</string>
    <string>$HEAVY_SRC/gh-tools/pr_gate.py</string>
    <string>run</string>
    <string>--interval</string>
    <string>20</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$HOME/.local/bin:$brew_bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>GIT_TERMINAL_PROMPT</key>
    <string>0</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>StandardOutPath</key>
  <string>$log</string>
  <key>StandardErrorPath</key>
  <string>$log</string>
</dict>
</plist>
EOF
restart_agent "$LABEL" "$plist"

# The dashboard, kept running by launchd too: it pushes jobs, gate checks and
# logs to the page as they happen, so it needs no terminal and no restart.
# Running this script again (after a new HEAVY_REF) restarts it on the new code.
dash_plist=$HOME/Library/LaunchAgents/$DASH_LABEL.plist
dash_log=$HOME/Library/Logs/heavy-dashboard.log
cat >"$dash_plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$DASH_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/python3</string>
    <string>-B</string>
    <string>$HEAVY_SRC/dashboard/factory/server.py</string>
    <string>--host</string>
    <string>127.0.0.1</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$HOME/.local/bin:$brew_bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>StandardOutPath</key>
  <string>$dash_log</string>
  <key>StandardErrorPath</key>
  <string>$dash_log</string>
</dict>
</plist>
EOF
restart_agent "$DASH_LABEL" "$dash_plist"

if [ "$ci_account" = yes ]; then
  sh "$root/.ci/setup-ci-user.sh"
fi

say ""
say "The gate runs: open PRs into main get the ci-cd/gate status within a few minutes."
say "Log: $log"
[ "$ci_account" = yes ] || say "Checks run as you. To run them as their own account: sh .ci/setup-ci-user.sh (docs/adr/0064)"
say "Dashboard: http://127.0.0.1:43002/ (tabs 4 and 5 are the Gate and its logs), always on. Its log: $dash_log"
if pmset -g 2>/dev/null | grep -Eq '^ +sleep +[1-9]'; then
  say "This Mac sleeps when idle, and PRs wait while it sleeps: turn on Prevent automatic sleeping (System Settings > Energy)."
fi
if [ -n "$without_bun" ]; then
  fail "Bun $bun_version is not on$without_bun (the reason is above). Run this again with that machine on: until then, checks that heavy sends there fail"
fi
