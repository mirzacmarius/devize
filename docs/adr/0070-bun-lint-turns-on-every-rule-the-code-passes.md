# `bun lint` turns on every rule the code passes

Builds on ADR 0069. Marius asked on 10 December 2026 for lint under 1 second with `bun lint`, every rule on that can be. Biome linted the repository, one Turbo task per package: 1.7 s without Turbo's cache on a 4-core machine.

## How

- `bun lint` exists only in Bun's canary so far. `tooling/bun-canary` pins one canary, `1.4.5-canary.20261210.1`, as optional dependencies on each platform's `@oven/bun-*` package; Bun installs only the one for its machine. `tooling/bun-canary/run.ts` runs it. When a stable Bun has `bun lint`, `packageManager` moves to it and the package goes.
- The rules live in `bunfig.toml`'s `[lint]`, `bun lint`'s own config (the repository had no `.oxlintrc.json`). Every category is an error, and so is every rule outside the categories: Bun's own, `bun:test`, React, import and Node. That is 528 rules with no finding today. The 246 rules with findings are off and named in three groups: layout (`bun fmt` owns it), style the code does not follow (with the number of places), and possible bugs still to read (44 rules, with their counts).
- The rules that need types are off for now (`typeAware = false`): with them a run takes 11 s here and reports 480 places to read first.
- Biome stays for 37 rules, run by `biome check .` from the root: 20 that `bun lint` has no rule for (such as `noStringCaseMismatch`, `noXorAsExponentiation`, `useWhile`, Biome's JSON rules), and 17 whose `bun lint` counterpart reads more strictly and so has findings (such as `noDoubleEquals`, which allows `== null`, against `eqeqeq`). Its import sorting, which only `packages/ui` checked, now covers the whole repository. `bun run lint` is `bun lint`, then `biome check .`, then `sherif`.
- The six `biome-ignore` comments for rules that moved became `eslint-disable-next-line <rule> -- <why>`, with their reasons; the one for a rule Biome kept stays.

## Side by side

Biome's migration table (`biome migrate eslint`) mapped every rule `bun lint` has to Biome's. Of the 206 JavaScript rules Biome ran, the ones with no counterpart, or whose counterpart is off, stay in Biome. On a file of planted mistakes the old Biome setup reported 12 rules; the new pair reported the same 12 and 5 more (`bad-min-max-func`, `noXorAsExponentiation`, `operator-assignment`, `vars-on-top`, `bun/format`). `no-empty-pattern` needed `allowObjectPatternsAsParameters = false` and `no-unused-vars` `args = "all"` to report what Biome did.

| 4-core Linux sandbox                 | Biome (Turbo, 5 packages) | `bun lint` + `biome check` + `sherif` |
| ------------------------------------ | ------------------------- | ------------------------------------- |
| `bun run lint`, no cache             | 1.66–1.70 s               | 0.82–0.86 s                           |
| `bun run lint`, every package cached | 0.57 s                    | (no cache needed)                     |
| JavaScript rules on                  | 206                       | 528 + 37                              |

## Consequences

- A rule turns on by deleting its `"off"` line once its findings are fixed or marked.
- New code meets 528 rules it did not before; `bun run lint` names the rule, and `bun lint --explain <rule>` says why.
- The canary is a pinned file, not a moving tag, so a run gives the same answer until someone moves the pin.
