/**
 * Runs Bun's canary build, pinned in this package's optionalDependencies, for
 * a command that stable Bun doesn't have yet: `bun lint` (ADR 0070).
 *
 *   bun tooling/bun-canary/run.ts lint --no-script
 *
 * Bun installs only the package of this machine's platform. When a stable Bun
 * has the command, move `packageManager` to it and delete this package.
 */
const arch = process.arch === "arm64" ? "aarch64" : "x64";
const name = `@oven/bun-${process.platform}-${arch}`;
const binary = Bun.resolveSync(`${name}/bin/bun`, import.meta.dir);
const run = Bun.spawnSync([binary, ...process.argv.slice(2)], {
  stdio: ["inherit", "inherit", "inherit"],
});
process.exit(run.exitCode ?? 1);
