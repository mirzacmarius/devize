# One check lists every failure and keeps to its budget

Builds on ADR 0067. Marius's CI plan of 10 December 2026 asks the small checks to be one job that lists every failure, and every job to fail when it passes its budget, so CI stays fast after it is made fast.

## How

- **Lint, format and types are one check.** The gate's `lint` check runs `bun run lint`, `bun run format:check` and `bun run typecheck` (`.ci/factory.json`); the `typecheck` check is gone. On PR 119 the two checks each spent 6–7 s syncing the tree and 6 s installing on the iMac before 15 s and 13 s of work; now that setup happens once. A PR that changes only docs now runs the type check too.
- **Every script runs.** `.ci/run.sh` runs each script it is given even after one fails, then prints a table (wall time, CPU time, budget, target) and the list of every failure. Before, the first failure ended the check, so a format error hid a type error.
- **Budgets in CPU seconds.** A script fails its check when it spends more CPU time (user and system, its children included) than its budget in `run.sh`, which is about twice what it spent on the iMac on main. CPU time, not the wall clock: the Macs also run other repositories' jobs (on PR 119, the iMac's load reached 24.8 on 8 cores and the MacBook's 41), and a change should not go red because the host was busy. A slower test, a heavier lint rule or a build that does more work spends more CPU anywhere. The wall time is printed next to the plan's target (lint and format 1 s, types 5 s, tests 30 s, build 35 s, install 15 s), marked when slower, without failing.
- A budget is raised only in its own pull request, with the reason.
- **`run.sh` is tested where it runs.** `tooling/ci/run.test.ts` runs it with a stub `bun` and the host's own `sh` and `awk`, so the gate's test check runs it on the Macs. The first version of this change printed its table with awk syntax that macOS's awk (20200816) rejects; the table came out empty, the script found no failure in it, and the check passed even when a script failed. The gate went green on it. Linux's awk accepted it, so nothing caught it before a run on a Mac with a stub that always fails. Against that version, four of the test's five cases fail under the one-true-awk.

## Consequences

- The check's log ends with where its time went, so a slow run can be read without a session on the Mac.
- CPU time grows a little when a host is crowded (shared caches, hyper-threads), which the twofold margin absorbs.
- Heavy's job slot (`HEAVY_CPUS`) is 2 for every Devize check, while the CPUs it reserves are learned from the check's past peaks (3–7). The tools keep their default of one worker per core rather than 2.
