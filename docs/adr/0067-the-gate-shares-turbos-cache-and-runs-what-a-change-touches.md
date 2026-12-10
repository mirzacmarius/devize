# The gate shares Turbo's cache and runs what a change touches

Builds on ADR 0053. Heavy gives each check of `.ci/factory.json` a fresh copy of the tree, so every PR installed its dependencies five times and every Turbo task ran from scratch, even for packages the PR did not touch. The five checks also took the whole 300 s that heavy allows a gate, which left no room for a new one. Marius asked on 10 December 2026 to make CI faster.

## How

- **One Turbo cache on the CI Mac.** Each check runs `.ci/run.sh`, which points `TURBO_CACHE_DIR` at `~/.cache/devize-ci/turbo`, outside heavy's copies, then installs and runs the `bun run` scripts it is given. Turbo keys an entry on a package's files, its dependencies (the app depends on `@devize/web`, so a site change rebuilds the app) and the env that `turbo.json` names, so a hit replays the result those same inputs gave. Tried on a fresh copy: `typecheck` went from 87 s to under a second, and the app and site build from 32 s to under a second. Entries unused for a week are deleted at the start of each check, since Turbo's local cache has no limit of its own. `CI_TURBO_CACHE=off` turns it off for a run.
- **One check fewer.** `format` joins `lint` (`bun run lint` then `bun run format:check`), which saves an install. Its time is the two checks' together, so the gate's 300 s now hold `e2e` (ADR 0066) as well.
- **A change runs the checks it can break.** `typecheck`, `test`, `build` and `e2e` run only when the change touches `apps/`, `packages/`, `tooling/`, `.ci/` or the root files they read (`package.json`, `bun.lock`, `bunfig.toml`, `turbo.json`, `tsconfig.json`, `.node-version`). A PR that changes only docs, ADRs or `AGENTS.md` runs `lint` alone. `main`'s tip still runs every check.
- **Lint before the push.** `bun install` sets `core.hooksPath` to `.githooks` (`prepare` in `package.json`), whose `pre-push` runs `bun run lint` and `bun run format:check` on the working tree, so a lint error fails in seconds on the agent's machine instead of minutes later on the Mac. `git push --no-verify` skips it. It does nothing where `node_modules` is missing, and `.githooks/install.sh` does nothing outside a Git checkout, as in heavy's copies.

## Consequences

- An unchanged package's typecheck, lint and build cost about nothing, so a PR's wait is mostly its install, its tests and what it changed.
- A hit trusts Turbo's inputs. A task that reads a file Turbo does not see as an input could replay a stale result. The tasks today read only their package's files and the env in `turbo.json`; a new env var a build reads goes in `turbo.json`'s `env`, as before.
- A new root file that the checks read goes in the `when.changed` lists of `.ci/factory.json`, or a PR that changes only that file runs `lint` alone.
- The cache grows with the week's work, in the CI account's home on the Mac.
