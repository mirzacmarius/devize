import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  budgets,
  check,
  judge,
  type Outcome,
  report,
  spawn,
  steps,
} from "./check.js";

// tooling/ci/check.ts decides whether the gate goes green, so a bug in it
// passes every PR. These run its decisions on made-up outcomes, so no test
// here depends on how fast the host starts a process; the last two run real
// commands, on the Bun and the system of the host that runs the tests.

const passed = { exitCode: 0, wall: 0.5, cpu: 0.5 };

/** Runs a check whose commands end as `outcomes` says, by script name. */
function fake(args: string[], outcomes: Record<string, Outcome> = {}) {
  const ran: string[] = [];
  const printed: string[] = [];
  const rows = check(
    args,
    (command) => {
      ran.push(command.join(" "));
      const name = command[1] === "run" ? command[2] : command[1];
      return outcomes[name ?? ""] ?? passed;
    },
    (line) => printed.push(line),
  );
  return { ran, printed, rows, lines: report(rows, "host") };
}

describe("a check", () => {
  test("passes when every script passes, with a row for each", () => {
    const { ran, rows, lines } = fake(["lint", "format:check"]);
    expect(ran).toEqual([
      "bun install --frozen-lockfile",
      "bun run lint",
      "bun run format:check",
    ]);
    expect(rows.map((row) => [row.name, row.note])).toEqual([
      ["install", "ok"],
      ["lint", "ok"],
      ["format:check", "ok"],
    ]);
    expect(rows.some((row) => row.failed)).toBe(false);
    expect(lines.join("\n")).not.toContain("failed");
  });

  test("runs every script after a failure and lists each failure", () => {
    const failing = { exitCode: 3, wall: 1, cpu: 1 };
    const { ran, lines } = fake(["lint", "format:check", "test"], {
      lint: failing,
      test: failing,
    });
    expect(ran).toHaveLength(4);
    expect(lines).toContain("[ci] failed: lint test");
    expect(lines.find((line) => line.startsWith("[ci] lint"))).toEndWith(
      "exit 3",
    );
    expect(
      lines.find((line) => line.startsWith("[ci] format:check")),
    ).toEndWith("ok");
  });

  test("stops when the install fails", () => {
    const { ran, printed, lines } = fake(["lint"], {
      install: { exitCode: 1, wall: 1, cpu: 1 },
    });
    expect(ran).toEqual(["bun install --frozen-lockfile"]);
    expect(printed).toContain("[ci] the install failed, so nothing else ran");
    expect(lines).toContain("[ci] failed: install");
  });

  test("fails a script killed by a signal", () => {
    const { lines } = fake(["test"], {
      test: { exitCode: null, signal: "SIGKILL", wall: 1, cpu: 1 },
    });
    expect(lines).toContain("[ci] failed: test");
    expect(lines.find((line) => line.startsWith("[ci] test"))).toEndWith(
      "killed by SIGKILL",
    );
  });

  test("passes a script's flags to it", () => {
    const { ran } = fake([
      "build",
      "--filter=@devize/app",
      "--filter=@devize/web",
    ]);
    expect(ran).toContain(
      "bun run build --filter=@devize/app --filter=@devize/web",
    );
    expect(() => steps(["--filter=@devize/app"])).toThrow("before any script");
  });
});

describe("a script's budget", () => {
  const budget = { cpu: 10, wall: 1 };

  test("fails a script that spends more CPU time than its budget", () => {
    const row = judge("lint", { exitCode: 0, wall: 0.5, cpu: 10.1 }, budget);
    expect(row).toMatchObject({ note: "over its CPU budget", failed: true });
  });

  test("marks a script slower than its target without failing it", () => {
    const row = judge("lint", { exitCode: 0, wall: 1.3, cpu: 2 }, budget);
    expect(row).toMatchObject({
      note: "slower than the target",
      failed: false,
    });
  });

  test("names each budget in the table", () => {
    const [header, row] = report(
      [judge("lint", { exitCode: 0, wall: 0.84, cpu: 5.6 }, budget)],
      "imac, 16 CPUs, load 1.00 2.00 3.00",
    );
    expect(header).toEndWith("enforced; imac, 16 CPUs, load 1.00 2.00 3.00)");
    expect(row).toBe(
      "[ci] lint               0.8 s     5.6 s    10 s     1 s   ok",
    );
  });

  // A check outside .ci/run.sh, or a script without a budget, could grow
  // slower or heavier with nothing to fail it.
  test("covers every script of every check in .ci/factory.json", () => {
    const factory = JSON.parse(
      readFileSync(join(import.meta.dir, "../../.ci/factory.json"), "utf8"),
    ) as { gate: { checks: { id: string; run: string[] }[] } };
    for (const { id, run } of factory.gate.checks) {
      expect({ id, runner: run.slice(0, 2) }).toEqual({
        id,
        runner: ["sh", ".ci/run.sh"],
      });
      for (const step of steps(run.slice(2))) {
        expect({ id, script: step.name, budget: budgets[step.name] }).toEqual({
          id,
          script: step.name,
          budget: expect.any(Object),
        });
      }
    }
  });
});

describe("a command the check runs", () => {
  test("reports how it ended", () => {
    const outcome = spawn([process.execPath, "-e", "process.exit(3)"], "pipe");
    expect(outcome.exitCode).toBe(3);
  });

  test("counts the CPU time of the processes under it", () => {
    // `bun run test` spends its time in workers. The innermost process spends
    // 0.3 s of CPU time, however long the host takes to give it that. It reads
    // its CPU time every 100,000 turns: reading it every turn cost another
    // 0.85 s of system time, and four times the wall time on a busy Mac.
    const busy =
      "const t = process.cpuUsage(); let i = 0; while (++i % 100000 !== 0 || process.cpuUsage(t).user < 300000) {}";
    const outcome = spawn(
      [
        process.execPath,
        "-e",
        `Bun.spawnSync([process.execPath, "-e", ${JSON.stringify(busy)}])`,
      ],
      "pipe",
    );
    expect(outcome.exitCode).toBe(0);
    expect(outcome.cpu).toBeGreaterThanOrEqual(0.3);
  });
});
