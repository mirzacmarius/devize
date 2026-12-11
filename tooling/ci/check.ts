/**
 * Runs one check of `.ci/factory.json` on a CI Mac (ADR 0072): installs the
 * dependencies, then runs each `bun run` script named in its arguments.
 *
 *   bun tooling/ci/check.ts lint format:check typecheck
 *   bun tooling/ci/check.ts build --filter=@devize/app --filter=@devize/web
 *
 * An argument that starts with - belongs to the script before it.
 *
 * Every script runs, even after one fails, and the check ends with a table of
 * what each took and the list of every failure. A script also fails when it
 * spends more CPU time than its budget below: CPU time, not the wall clock,
 * because the Macs run other repositories' jobs too and a change should not
 * go red because the host was busy. The wall clock is shown next to the
 * target of the CI plan.
 *
 * It runs on the Bun that runs the check and starts no process but the
 * scripts. Its first version, in sh, printed its table with awk syntax that
 * macOS's awk rejects and so passed every check on the Macs; the second
 * started some twenty perl, awk and tail processes per check, and one of its
 * tests waited more than 5 s for them on a busy iMac.
 */
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { availableParallelism, homedir, hostname, loadavg } from "node:os";
import { join } from "node:path";
import { nodeModulesFolders, pinNativeFiles } from "./native.js";

/** CPU seconds a script may spend, and the plan's wall-clock target. */
export interface Budget {
  cpu: number;
  wall: number;
}

/**
 * About twice what the iMac spent on PR 120 (11 December 2026), whose load
 * was 27–30 for part of the run. Raise one only in its own pull request, with
 * the reason.
 */
export const budgets: Readonly<Record<string, Budget>> = {
  // 1–1.4 s from Bun's cache; a lockfile change downloads and unpacks more.
  install: { cpu: 60, wall: 15 },
  lint: { cpu: 12, wall: 1 },
  "format:check": { cpu: 3, wall: 1 },
  typecheck: { cpu: 100, wall: 5 },
  test: { cpu: 200, wall: 30 },
  build: { cpu: 150, wall: 35 },
  // Checks the browser is in Playwright's cache; a new Playwright downloads
  // and unpacks it once (6 s CPU in the cloud sandbox).
  "e2e:browser": { cpu: 30, wall: 2 },
  // Counts the two Vite builds, Playwright and Chromium: 75–79 s in the cloud
  // sandbox (4 CPUs, 11 December 2026). Not the Convex backend or wrangler
  // (another 22 s there), which e2e/run.ts stops without waiting for.
  e2e: { cpu: 150, wall: 30 },
};

export interface Step {
  name: string;
  command: string[];
}

/** How a command ended, and its wall and CPU seconds. */
export interface Outcome {
  exitCode: number | null;
  signal?: string | undefined;
  wall: number;
  cpu: number;
}

export interface Row {
  name: string;
  wall: number;
  cpu: number;
  budget: Budget | undefined;
  note: string;
  failed: boolean;
}

/** The install, then one step per script with the flags that follow it. */
export function steps(args: readonly string[]): Step[] {
  const scripts: string[][] = [];
  for (const arg of args) {
    const last = scripts.at(-1);
    if (arg.startsWith("-")) {
      if (!last) {
        throw new Error(`${arg} comes before any script`);
      }
      last.push(arg);
    } else {
      scripts.push([arg]);
    }
  }
  return [
    { name: "install", command: ["bun", "install", "--frozen-lockfile"] },
    ...scripts.map(([name = "", ...flags]) => ({
      name,
      command: ["bun", "run", name, ...flags],
    })),
  ];
}

/** Whether a step failed, by its exit and its CPU budget. */
export function judge(
  name: string,
  outcome: Outcome,
  budget: Budget | undefined = budgets[name],
): Row {
  const row = { name, wall: outcome.wall, cpu: outcome.cpu, budget };
  if (outcome.exitCode !== 0) {
    const note =
      outcome.exitCode === null
        ? `killed by ${outcome.signal ?? "a signal"}`
        : `exit ${outcome.exitCode}`;
    return { ...row, note, failed: true };
  }
  if (budget && outcome.cpu > budget.cpu) {
    return { ...row, note: "over its CPU budget", failed: true };
  }
  if (budget && outcome.wall > budget.wall) {
    return { ...row, note: "slower than the target", failed: false };
  }
  return { ...row, note: "ok", failed: false };
}

/**
 * Runs the steps with `run`, each after the last, all of them unless the
 * install fails, and returns a row for each.
 */
export function check(
  args: readonly string[],
  run: (command: readonly string[]) => Outcome,
  print: (line: string) => void,
): Row[] {
  const rows: Row[] = [];
  for (const step of steps(args)) {
    print(`[ci] ${step.command.join(" ")}`);
    const outcome = run(step.command);
    rows.push(judge(step.name, outcome));
    if (step.name === "install" && outcome.exitCode !== 0) {
      print("[ci] the install failed, so nothing else ran");
      break;
    }
  }
  return rows;
}

const seconds = (value: number) => `${value.toFixed(1)} s`;

/** The table that ends the check's log, then its failures. */
export function report(rows: readonly Row[], host: string): string[] {
  const lines = [
    `script            wall       CPU  budget  target   (the CPU budget is enforced; ${host})`,
    ...rows.map((row) =>
      [
        row.name.padEnd(14),
        seconds(row.wall).padStart(9),
        seconds(row.cpu).padStart(9),
        (row.budget ? `${row.budget.cpu} s` : "-").padStart(7),
        (row.budget ? `${row.budget.wall} s` : "-").padStart(7),
        `  ${row.note}`,
      ].join(" "),
    ),
  ];
  const failed = rows.filter((row) => row.failed).map((row) => row.name);
  if (failed.length > 0) {
    lines.push(`failed: ${failed.join(" ")}`);
  }
  return lines.map((line) => `[ci] ${line}`);
}

/**
 * Runs a command and measures it. The CPU time is the user and system time
 * of the command and of every process under it that ended before it, as
 * `wait4` reports it: `bun run test` spends its time in its workers.
 */
export function spawn(
  command: readonly string[],
  output: "inherit" | "pipe" = "inherit",
): Outcome {
  const start = performance.now();
  const child = Bun.spawnSync([...command], {
    stdio: ["inherit", output, output],
    windowsHide: true,
  });
  const wall = (performance.now() - start) / 1000;
  // Bun's types say number; at run time these are bigints.
  const { user, system } = child.resourceUsage.cpuTime;
  return {
    exitCode: child.exitCode,
    signal: child.signalCode === null ? undefined : String(child.signalCode),
    wall,
    cpu: (Number(user) + Number(system)) / 1_000_000,
  };
}

const week = 7 * 24 * 60 * 60 * 1000;

/**
 * Heavy gives every check a fresh copy of the tree, so Turbo would start with
 * an empty cache each time. TURBO_CACHE_DIR points every check at one cache
 * outside the copies, so the build replays what an unchanged package already
 * passed. Turbo keys an entry on the package's files, its dependencies and
 * the env of turbo.json, so a hit is the result those inputs gave. Entries
 * unused for a week are deleted first; the cache keeps no limit of its own.
 * CI_TURBO_CACHE moves it, and CI_TURBO_CACHE=off turns it off for one run.
 */
export function useTurboCache(env: Record<string, string | undefined>): void {
  env.TURBO_TELEMETRY_DISABLED = "1";
  const cache = env.CI_TURBO_CACHE || join(homedir(), ".cache/devize-ci/turbo");
  if (cache === "off") {
    return;
  }
  mkdirSync(cache, { recursive: true });
  const now = Date.now();
  for (const entry of readdirSync(cache, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      // Another check may have deleted it since the listing.
      const stat = statSync(path, { throwIfNoEntry: false });
      if (stat && now - stat.mtimeMs > week) {
        rmSync(path, { force: true });
      }
    }
  }
  env.TURBO_CACHE_DIR = cache;
}

/**
 * On a Mac, links the platform packages' native files to copies at fixed
 * paths (tooling/ci/native.ts), so macOS checks each once, not in every
 * check. CI_NATIVE_CACHE moves the copies, and CI_NATIVE_CACHE=off turns it
 * off for one run.
 */
function useNativeCache(env: Record<string, string | undefined>): void {
  const cache =
    env.CI_NATIVE_CACHE || join(homedir(), ".cache/devize-ci/native");
  if (process.platform !== "darwin" || cache === "off") {
    return;
  }
  const start = performance.now();
  const { files, copied } = pinNativeFiles(
    nodeModulesFolders(process.cwd()),
    cache,
    "darwin",
  );
  const took = ((performance.now() - start) / 1000).toFixed(2);
  console.log(
    `[ci] ${files} native files run from ${cache} (${copied} copied there now), in ${took} s`,
  );
}

if (import.meta.main) {
  useTurboCache(process.env);
  const rows = check(
    process.argv.slice(2),
    (command) => {
      const outcome = spawn(command);
      if (command[1] === "install" && outcome.exitCode === 0) {
        useNativeCache(process.env);
      }
      return outcome;
    },
    (line) => console.log(line),
  );
  const [one, five, fifteen] = loadavg().map((load) => load.toFixed(2));
  const host = `${hostname()}, ${availableParallelism()} CPUs, load ${one} ${five} ${fifteen}`;
  console.log("");
  for (const line of report(rows, host)) {
    console.log(line);
  }
  if (rows.some((row) => row.failed)) {
    process.exitCode = 1;
  }
}
