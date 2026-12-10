# `bun check` type checks every project in one run

Builds on ADR 0067. Marius asked on 10 December 2026 for a type check under 5 seconds with `bun check` on TypeScript 7. After PR #105 moved `tsc` to TypeScript 7, `turbo typecheck` still started one `tsc` per package and took 26 s on a 4-core machine without its cache; on the CI Macs it took 31 s at the median (MacBook) and 95 s (iMac Pro) before TypeScript 7.

## How

- `bun check` (Bun 1.4.5) is TypeScript 7's checker inside Bun, on every core. The root `check` script runs it on `tsconfig.check.json`, which only lists the projects: the app, the site, the Convex functions, `packages/forms` and `packages/ui`, plus `tsconfig.repo.json` for the root `test.preload.ts` and `packages/backend/scripts`, which no project checked before. `bun run typecheck` stays as another name for it.
- The packages' own `typecheck` scripts and Turbo's `typecheck` task are gone. Each project keeps its own `tsconfig.json`, which editors read.
- Before the switch, both checkers ran on a tree with six planted errors (a wrong type in a script, a wrong JSX prop, an unused `@ts-expect-error`, a missing module, a possibly undefined value, a missing property) across all five projects: `tsc` and `bun check` reported the same 11 errors at the same lines, since the packages see each other's files.

## Consequences

- The whole check takes 6 s on a 4-core machine with no cache, and no package needs Turbo's cache to be fast.
- A new project, or a TypeScript file outside every project, goes in `tsconfig.check.json` or `tsconfig.repo.json`, or nothing checks it.
- The `typescript` package stays for editors; `bun check` does not read it.
