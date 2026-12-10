# Heavy comes from Marius's own copy

Builds on ADR 0053. Heavy is someone else's v0 project, and Devize needed changes to its PR gate that its author has not made. Marius chose on 10 December 2026 to keep a private copy, `mirzacmarius/heavy`, and pin that instead of `pnkfluffy/heavy`.

## How

- `mirzacmarius/heavy`'s `main` started at `b681009`, the upstream commit ADR 0053 pinned, and `upstream-main` holds upstream's `main` as it was then. Changes land there by PR. A change useful to everyone can go upstream as a PR too.
- `.ci/setup-mac.sh` clones it with the Mac's `gh` login (`gh auth setup-git`), moves an older checkout's `origin` to it, and checks out `HEAVY_REF`. Moving the pin is still a PR of its own, followed by running the script on the Mac, which restarts the gate.
- The first change ([heavy#1](https://github.com/mirzacmarius/heavy/pull/1)): a red or stuck `ci-cd/gate` ends with an outcome code that says whose problem it is, `HV-1xx` the CI machines and `HV-2xx` the change, and a red PR gets one comment from the gate with the end of each failing check's log, edited to say passed once the PR is green.

## Consequences

- Agents can fix a red gate from the PR alone, and stop waiting on a gate whose code says the Mac is the problem.
- Check logs appear on PRs, which are public while the repository is. Today they hold only lint, type, test and build output.
- Upstream fixes reach Devize only when someone brings them into the copy.
