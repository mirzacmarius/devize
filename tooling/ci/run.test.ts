import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// .ci/run.sh decides whether the gate goes green, so a bug in it passes
// every PR. Its first version printed its table with awk syntax that macOS's
// awk rejects, and then found no failure in the empty table: every check
// passed on the Macs. These run it with the host's own sh and awk, and a
// stub bun, so the gate's test check runs them on the Macs themselves.
const script = join(import.meta.dir, "../../.ci/run.sh");
const stubs = mkdtempSync(join(tmpdir(), "devize-ci-"));

afterAll(() => rmSync(stubs, { recursive: true, force: true }));

/** Runs run.sh with a `bun` that runs `stub` (sh) with bun's arguments. */
function run(stub: string, args: string[]) {
  const dir = mkdtempSync(join(stubs, "bin-"));
  writeFileSync(join(dir, "bun"), `#!/bin/sh\n${stub}\n`);
  chmodSync(join(dir, "bun"), 0o755);
  // eslint-disable-next-line bun/no-unportable-commands -- run.sh is for the CI Macs, whose sh this tests
  const result = Bun.spawnSync(["sh", script, ...args], {
    windowsHide: true,
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      CI_TURBO_CACHE: "off",
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const output = result.stdout.toString() + result.stderr.toString();
  return { code: result.exitCode, output };
}

const row = (name: string, note: string) =>
  new RegExp(`^\\[ci\\] ${name} +[\\d.]+ s +[\\d.]+ s .* ${note}$`, "m");

describe(".ci/run.sh", () => {
  test("passes when every script passes, with a row for each", () => {
    const { code, output } = run("exit 0", ["lint", "format:check"]);
    expect(output).toMatch(row("install", "ok"));
    expect(output).toMatch(row("lint", "ok"));
    expect(output).toMatch(row("format:check", "ok"));
    expect(code).toBe(0);
  });

  test("runs every script after a failure and lists each failure", () => {
    const { code, output } = run('case "$2" in lint|test) exit 3 ;; esac', [
      "lint",
      "format:check",
      "test",
    ]);
    expect(output).toMatch(row("lint", "exit 3"));
    expect(output).toMatch(row("format:check", "ok"));
    expect(output).toMatch(row("test", "exit 3"));
    expect(output).toContain("[ci] failed: lint test");
    expect(code).toBe(1);
  });

  test("fails when the install fails, without running the scripts", () => {
    const { code, output } = run('[ "$1" = install ] && exit 1', ["lint"]);
    expect(output).toContain("the install failed");
    expect(output).not.toContain("[ci] bun run lint");
    expect(code).toBe(1);
  });

  test("compares the time with its limit", () => {
    // lint's wall-clock target is 1 s; past it the row says so, without
    // failing. The CPU budget goes through the same comparison.
    const { code, output } = run('[ "$2" = lint ] && sleep 1.3; exit 0', [
      "lint",
    ]);
    expect(output).toMatch(row("lint", "slower than the target"));
    expect(code).toBe(0);
  });

  test("passes a script's flags to it", () => {
    const { output } = run('echo "args: $*"', [
      "build",
      "--filter=@devize/app",
      "--filter=@devize/web",
    ]);
    expect(output).toContain(
      "args: run build --filter=@devize/app --filter=@devize/web",
    );
  });
});
