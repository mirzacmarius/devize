# One check lists every failure and keeps to its budget

Builds on ADR 0067. Marius's CI plan of 10 December 2026 asks the small checks to be one job that lists every failure, and every job to fail when it passes its budget, so CI stays fast after it is made fast.

## How

- **Lint, format and types are one check.** The gate's `lint` check runs `bun run lint`, `bun run format:check` and `bun run typecheck` (`.ci/factory.json`); the `typecheck` check is gone. On PR 119 the two checks each spent 6–7 s syncing the tree and 6 s installing on the iMac before 15 s and 13 s of work; now that setup happens once. A PR that changes only docs now runs the type check too.
- **Every script runs.** `.ci/run.sh` runs each script it is given even after one fails, then prints a table (wall time, CPU time, budget, target) and the list of every failure. Before, the first failure ended the check, so a format error hid a type error.
- **Budgets in CPU seconds.** A script fails its check when it spends more CPU time (user and system, its children included) than its budget in `tooling/ci/check.ts`, which is about twice what it spent on the iMac on PR 120. CPU time, not the wall clock: the Macs also run other repositories' jobs (on PR 119, the iMac's load reached 24.8 on 8 cores and the MacBook's 41), and a change should not go red because the host was busy. A slower test, a heavier lint rule or a build that does more work spends more CPU anywhere. The wall time is printed next to the plan's target (lint and format 1 s, types 5 s, tests 30 s, build 35 s, install 15 s), marked when slower, without failing.
- A budget is raised only in its own pull request, with the reason.
- **The check runs on Bun, with no helper process.** `.ci/run.sh` only hands its arguments to `tooling/ci/check.ts`, which spawns the install and the scripts and nothing else, measures each with the user and system time `wait4` reports for it and everything under it, and decides from exit codes and numbers, not from text. Its first version was sh: it printed its table with awk syntax that macOS's awk (20200816) rejects, the table came out empty, the script found no failure in it, and the check passed on the Macs even when a script failed; the gate went green on it. The second, still sh, started some twenty perl, awk and tail processes per check, and its test, which ran it with a stub `bun`, waited more than 5 s for them on the iMac at load 27–30 and passed only on the gate's retry. `tooling/ci/check.test.ts` now runs the check's decisions on made-up outcomes, so no case depends on how fast a busy host starts a process; two cases run real commands on the host's Bun, one of them proving the CPU time includes the processes under the command (`bun run test` spends its time in workers).

## Consequences

- The check's log ends with where its time went, so a slow run can be read without a session on the Mac.
- CPU time grows a little when a host is crowded (shared caches, hyper-threads), which the twofold margin absorbs.
- Heavy's job slot (`HEAVY_CPUS`) is 2 for every Devize check, while the CPUs it reserves are learned from the check's past peaks (3–7). The tools keep their default of one worker per core rather than 2.

## The end-to-end check too (11 December 2026)

- The `e2e` check runs `sh .ci/run.sh e2e:browser e2e` like the others, so it has a budget and its table: `e2e:browser` (Playwright's browser in its cache) 30 s CPU, `e2e` 150 s CPU with a 30 s target. Before, it ran its own `sh -c` line, with no budget, the only check that could grow without failing.
- Its CPU time covers the two Vite builds, Playwright and Chromium (75–79 s in the cloud sandbox), not the Convex backend or wrangler (another 22 s there): `e2e/run.ts` stops them without waiting, so `wait4` never reports them.
- `tooling/ci/check.test.ts` fails when a check of `.ci/factory.json` does not go through `.ci/run.sh`, or names a script with no budget.

## No retry after a failure (11 December 2026)

- Heavy's gate ran every failed check once more and reported a pass as `HV-221`, which hides a check that needs a retry. Heavy 77db9b0 (mirzacmarius/heavy#9) reads `"failRetries": 0` from the `gate` object of `.ci/factory.json` and makes the first failure final for this repository only; a timeout and an infrastructure error keep their own retry.
- The order matters. Heavy before 77db9b0 refuses a factory file with a key it doesn't know (E-SCHEMA), and the gate reads `main`'s file, so setting the key before both Macs run 77db9b0 would stop the gate for every Devize PR. First `HEAVY_REF` moves to 77db9b0 and `.ci/setup-mac.sh` runs again on both Macs; then a second PR sets `"failRetries": 0`.
