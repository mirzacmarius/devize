# CI runs on heavy, on Marius's Mac

Changed in part by ADR 0067: the checks run through `.ci/run.sh` with one shared Turbo cache, `format` is part of `lint`, and `typecheck`, `test` and `build` run only for changes they can break.

Until now every push ran `.github/workflows/check.yml` on GitHub Actions: install, lint, formatting, typecheck, the unit tests and a production build of both apps. That is free only while the repository is public. A private repository on GitHub Free gets 2,000 minutes a month, and at the agents' pace in October (about 47 runs a day of almost 4 minutes each) they would last under two weeks. Vercel CI was considered in November and dropped as too expensive. Marius decided (10 December 2026) to run CI with [heavy](https://github.com/pnkfluffy/heavy), on his own Mac.

## How heavy checks a PR

Heavy runs jobs over SSH on machines you own. Its PR gate (`gh-tools/pr_gate.py`) runs on the Mac as a launchd agent:

- Every 20 seconds it lists the open PRs into `main`, and within seconds of a push it looks at the repository that was pushed to. It runs a PR only when its author and the account that pushed its head are in heavy's `pushers` (Marius's login, which every agent pushes as), and only from branches of this repository, never from forks.
- It tests the merge of the PR into `main` with the checks of `.ci/factory.json` at the tip of `main`: lint, format, typecheck, test and build. Each check is its own job and starts with `bun install --frozen-lockfile`. The build gets a placeholder `NEXT_PUBLIC_CONVEX_URL`, as before.
- It posts the result on the PR's head as the commit status `ci-cd/gate`, under Marius's login: `pending` while it runs, then `success`, or `failure` naming the checks that failed. It checks `main`'s tip too.

A check runs in a copy of the tree under `~/compute-router.noindex`, with the Node of `.node-version` (24, as on Vercel), which heavy downloads, and the exact Bun of `package.json`'s `packageManager`, which heavy takes only from `~/compute-router.noindex/bun/v<version>`. Heavy keeps notes in a `.heavy` folder of each copy, so `.gitignore` names it and the formatter skips it.

`.ci/setup-mac.sh` sets a Mac up, and can run again: Homebrew's rsync, Git and gh; an SSH key that only the Mac itself may use to sign in (heavy reaches its own Mac over SSH); heavy at a pinned commit; the Bun of `package.json`, there and on heavy's other machines; the repository's enrollment; and the launchd agent. Remote Login has to be on first.

Heavy can also send checks to other machines, which `heavy host add` gives it on the Mac. Since 10 December 2026 it has one, Marius's iMac. Each check goes to the machine that finishes it soonest: heavy learns from the check's own runs how fast each machine is at it (the Mac runs a check about three times faster than the iMac) and weighs that against the idle cores, so the iMac takes a check only when the Mac is full, and the Mac runs them all when the iMac doesn't answer. Such a machine needs SSH from the Mac without a password, Git, rsync 3.1 or later, `/usr/bin/python3` and the Bun of `package.json`. The script puts only the Bun there.

## Consequences

- CI costs nothing, whether the repository is public or private.
- CI runs only while the Mac is awake, even when the iMac is on, because the gate runs on the Mac. A PR that an agent opens while it sleeps stays `pending` until it wakes, and nobody merges it on CI's word meanwhile. The Mac should not sleep on power.
- Agents read `ci-cd/gate`, a commit status (`gh api repos/mirzacmarius/devize/commits/<sha>/status`), not a check run.
- The Mac and the iMac run the code of every PR that Marius's login pushes, with his account's rights. ADR 0064 moves the Mac's checks to their own account, `devize-ci`; the iMac still runs them as Marius until it gets one too. Agents push as that login, so what they push runs there. Heavy runs nothing that anyone else pushed.
- Moving `packageManager` to another Bun fails the checks on every machine that lacks it ("job requests Bun …, but it is not installed") until `.ci/setup-mac.sh` runs again on the Mac. When a machine doesn't answer, the script does the rest, then ends with an error that names it.
- Heavy is v0, published in December 2026, and its author promises no support. The script pins a commit; moving it is a PR of its own. ADR 0065 moves the pin to Marius's own copy, `mirzacmarius/heavy`.
- `check.yml` ran beside the gate until the gate had passed on the Mac, and was then removed: the repository uses no Actions minutes.
