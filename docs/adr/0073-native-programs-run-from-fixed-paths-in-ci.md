# Native programs run from fixed paths in CI

Builds on ADR 0072. The gate's lint check took 13.5 s on the iMac for 0.8 s of work; the time went to macOS, not to the tools.

## What we measured

macOS checks every program the first time it starts from a new path: `syspolicyd` reads the file (and scans it when it is new to the Mac), one file at a time for the whole Mac, before it may run. Heavy gives each check a fresh copy of the tree and `bun install` writes `node_modules` again, so every check started the same programs from new paths. On the iMac with nothing else running, first starts took 1.1–1.5 s for Bun's canary (147 MB), 0.6–1.4 s for Biome, 0.5–1 s for Turbo and 0.1–1.1 s for sherif; from a path the Mac had seen, the canary started in 0.02 s and Biome in 0.11 s. During PR 120's gate the scanner was busy without a break for 13.9 s, for 14 files, while the lint check waited.

Bun's hardlink install backend stops the scans in a second copy, but the install went from 1.2 s to 9–24 s, and a new path still cost the canary 1.1–1.2 s.

## Decision

After a check's install, on a Mac, `tooling/ci/check.ts` links each native program of the platform packages (an executable Mach-O file in a package named for `darwin`) to a copy in `~/.cache/devize-ci/native/<package>@<version>/`, made once per version with a copy-on-write clone (`tooling/ci/native.ts`). Every check then starts those programs from the same paths. A package's version names its bytes, as in Bun's own cache; a copy of another size is made again.

- Libraries (`.node`, `.dylib`) stay where they are: they find their neighbours by paths relative to themselves, as sharp finds libvips.
- The check's log says how many programs run from the cache and how many were copied there.
- `CI_NATIVE_CACHE` moves the cache; `CI_NATIVE_CACHE=off` turns it off for one run. Nothing changes off the Macs or on developers' machines.

## Consequences

- The Mac's security checks stay on; each program is checked once per version instead of once per check.
- The cache keeps every version it has seen; a version is 10 programs, about 300 MB as clones that share their blocks with Bun's cache until it is cleaned.
- A program edited in a copy's `node_modules` would change for every check; nothing in the build does that.
