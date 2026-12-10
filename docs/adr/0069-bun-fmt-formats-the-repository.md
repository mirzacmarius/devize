# `bun fmt` formats the repository

Builds on ADR 0068. Marius asked on 10 December 2026 for a format check under 1 second with `bun fmt`, the formatter built into Bun 1.4.5. Biome formatted the TypeScript and JSON files; it still lints them.

## How

- `bun run format` is `bun fmt` and `bun run format:check` is `bun fmt --check`, so the gate's `lint` check and the `pre-push` hook run it without a change of their own. `bunfig.toml`'s `[fmt]` skips the generated files (`_generated`, `routeTree.gen.ts`); `.gitignore` covers the rest.
- Biome's formatter is off, so `biome check` in `packages/ui` lints and sorts imports but no longer judges formatting. The packages' own `format` scripts are gone: the root formats everything.
- VS Code no longer formats on save with Biome, which would write the other style. Biome still fixes lint on save.

## Side by side

On the same tree, `bun fmt --list-files` covers all 1,056 files that Biome formatted and 79 more: the CSS, the HTML entry page, the Markdown (ADRs, README) and the web manifest. `bun fmt --debug-check` confirmed that formatting changes no file's meaning. The switch rewrote 38 files: Prettier's style breaks long `extends` and CSS custom properties differently, pads Markdown tables and adds trailing commas in JSONC.

| 4-core Linux sandbox   | Biome                    | `bun fmt`           |
| ---------------------- | ------------------------ | ------------------- |
| `bun run format:check` | 0.52–0.54 s, 1,056 files | 0.08 s, 1,135 files |

## Consequences

- An open pull request written in Biome's style fails `format:check` once this is on `main`: `bun run format` fixes it.
- `bun fmt` writes trailing commas in JSONC files such as `wrangler.jsonc`. A script that reads one parses it with `Bun.JSONC.parse`, not `JSON.parse`; the end-to-end tests' `serveApp` failed on the CI Mac until it did.
- Markdown and CSS are now checked too, so a hand-aligned table in an ADR is padded by the formatter.
