import { type ChildProcess, spawn } from "node:child_process";
import { createServer } from "node:net";

/** A port nobody listens on now, so runs side by side don't collide. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") {
          resolve(address.port);
        } else {
          reject(new Error("no port"));
        }
      });
    });
  });
}

/**
 * `bunx`, as the Bun running these scripts: a Bun installed without its
 * `bunx` link, as heavy's runner on the Mac was, still runs it.
 */
export const bunx = [process.execPath, "x"];

const running = new Set<ChildProcess>();

/**
 * Starts a long-running command in a process group of its own, so stopping it
 * also stops what it started, such as the Convex CLI's backend binary.
 * Its output goes to `log`, and to the terminal with E2E_VERBOSE=1.
 */
export function start(
  name: string,
  command: string[],
  options: {
    cwd: string;
    env?: NodeJS.ProcessEnv;
    onLine?: (line: string) => void;
  },
): ChildProcess {
  const [file, ...args] = command;
  if (!file) {
    throw new Error(`${name}: no command`);
  }
  const child = spawn(file, args, {
    cwd: options.cwd,
    env: options.env ?? process.env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  running.add(child);
  child.on("exit", () => running.delete(child));
  const verbose = process.env.E2E_VERBOSE === "1";
  let pending = "";
  const read = (chunk: Buffer) => {
    pending += chunk.toString();
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      recent.push(`[${name}] ${line}`);
      if (recent.length > 200) recent.shift();
      if (verbose) console.info(`[${name}] ${line}`);
      options.onLine?.(line);
    }
  };
  child.stdout?.on("data", read);
  child.stderr?.on("data", read);
  return child;
}

/** The last lines the started commands printed, to explain a failed start. */
const recent: string[] = [];
export function recentOutput(): string {
  return recent.join("\n");
}

/** Stops every command still running, with what they started. */
export function stopAll() {
  for (const child of running) {
    if (child.pid === undefined) continue;
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
}

/** Runs a command to its end; rejects with its output when it fails. */
export function run(
  command: string[],
  options: { cwd: string; env?: NodeJS.ProcessEnv },
): Promise<string> {
  const [file, ...args] = command;
  if (!file) {
    return Promise.reject(new Error("no command"));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    running.add(child);
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      running.delete(child);
      if (code === 0) {
        resolve(output);
      } else {
        reject(
          new Error(`${command.join(" ")} exited with ${code}:\n${output}`),
        );
      }
    });
  });
}

/**
 * Waits until `ready` resolves true, checking every 250 ms, and fails at once
 * when `child`, the command that should get there, stops.
 */
export async function waitFor(
  what: string,
  child: ChildProcess,
  ready: () => Promise<boolean>,
  timeoutMs: number,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await ready().catch(() => false)) return;
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(
        `${what} stopped before it was ready. Last output:\n${recentOutput()}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(
    `${what} wasn't ready after ${timeoutMs / 1000} s. Last output:\n${recentOutput()}`,
  );
}
