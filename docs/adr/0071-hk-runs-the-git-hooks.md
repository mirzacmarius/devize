# hk runs the Git hooks

Builds on ADR 0067, whose `pre-push` hook ran lint and the format check, and replaces that hook. Marius's CI plan of 10 December 2026 asks for hooks that agents cannot skip by forgetting a line in `AGENTS.md`: pre-commit formats and lints the staged files, pre-push runs the same checks as the gate, both in under 9 seconds.

## How

- **hk 2.16.0** ([jdx/hk](https://github.com/jdx/hk)) runs the hooks written in `hk.pkl`. `bun install` runs `.githooks/install.sh` (`prepare` in `package.json`), which downloads the release for the machine into the repository's Git directory (`.git/hk/2.16.0`, shared by every worktree, so deleting a worktree leaves the hooks working), checks it against the SHA-256 pinned in the script, and runs `hk install --legacy`, whose script shims in `.git/hooks` find hk there on any Git version. It never fails the install: outside a Git checkout (heavy's copies), offline, or on a machine hk has no release for (Intel Macs), it says the hooks are off and stops. It clears the `core.hooksPath` that ADR 0067 set.
- **pre-commit** formats the staged files with `bun fmt`, then lints the staged code with `bun lint` and Biome, fixing what each can fix and adding the fixes to the commit. Unstaged changes are set aside while it runs (`stash = "git"`), so only what is committed is checked. It took 0.3–0.4 s for a commit of a few files.
- **pre-push** runs `.githooks/verify.sh`: lint, format check and `bun check` on the whole tree, as the gate does, and then the tests the push can reach (`bun test --parallel --changed` against `origin/main`). A change to a file every test depends on (`package.json`, `bun.lock`, `bunfig.toml`, `test.preload.ts`, a `tsconfig`, `tooling/`, `.ci/`, the hooks) runs every test. Every check runs even after one fails, and the failures are listed at the end.
- `git commit --no-verify`, `git push --no-verify` or `HK=0` skip them.

## Consequences

- The gate still runs every check and every test on every PR. The hooks only move the usual failures to the agent's machine, seconds after the change.
- `bun test --changed` follows imports only. A test that reads a file it does not import (a fixture, a JSON read at run time) is not selected by a change to that file locally; the gate catches it.
- On a 4-core sandbox, a push that changes one file of `packages/forms` took 5.6–6.6 s (9 test files ran), and a push that runs every test about 24 s, over the 9 s target: those are the pushes that change what every test depends on.
- hk has no release for Intel Macs, so the iMac Pro commits without hooks. Its CI copies never had them.
