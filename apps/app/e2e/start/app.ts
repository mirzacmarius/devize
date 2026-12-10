import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { bunx, run, start, waitFor } from "./processes";

const app = path.resolve(import.meta.dirname, "../..");

// The Wrangler that serves the app as Cloudflare does: the version Workers
// Builds deploys with (README), fetched by `bun x` and cached.
const WRANGLER = "wrangler@4.172.1";
const web = path.resolve(app, "../web");

/**
 * Builds the website and the app against the tests' backend and puts them
 * together into e2e/.output/dist, as `bun run build` does into dist (ADR
 * 0057). Like a production build, without the byte budgets, Turnstile or
 * error reports.
 */
export async function buildApp(output: string, convexUrl: string) {
  const dist = path.join(output, "dist");
  await Promise.all([
    run([...bunx, "vite", "build", "--logLevel", "warn"], { cwd: web }),
    run(
      [
        ...bunx,
        "vite",
        "build",
        "--outDir",
        dist,
        "--emptyOutDir",
        "--logLevel",
        "warn",
      ],
      {
        cwd: app,
        env: {
          ...process.env,
          VITE_CONVEX_URL: convexUrl,
          // Set and empty, so an apps/app/.env.local can't turn them on.
          VITE_TURNSTILE_SITE_KEY: "",
          VITE_SENTRY_DSN: "",
        },
      },
    ),
  ]);
  await run(["bun", "scripts/with-site.ts", dist], { cwd: app });
}

/**
 * Serves the build with `wrangler dev`: Cloudflare's asset handling and the
 * app's Worker (worker/index.ts), from wrangler.jsonc with the build's folder.
 */
export async function serveApp(output: string, port: number): Promise<string> {
  const source = await readFile(path.join(app, "wrangler.jsonc"), "utf8");
  // wrangler.jsonc has whole-line comments only.
  const config = JSON.parse(
    source
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n"),
  ) as Record<string, unknown> & { assets: Record<string, unknown> };
  const local = {
    ...config,
    name: "devize-app-e2e",
    main: path.relative(output, path.join(app, String(config.main))),
    assets: { ...config.assets, directory: "./dist" },
  };
  const file = path.join(output, "wrangler.jsonc");
  await writeFile(file, `${JSON.stringify(local, null, 2)}\n`);

  const wrangler = start(
    "wrangler",
    [
      ...bunx,
      WRANGLER,
      "dev",
      "--config",
      file,
      "--ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--show-interactive-dev-session=false",
      "--log-level",
      "warn",
    ],
    {
      cwd: output,
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: "false",
        WRANGLER_HIDE_BANNER: "true",
      },
    },
  );
  const url = `http://127.0.0.1:${port}`;
  await waitFor(
    "wrangler dev",
    wrangler,
    async () => (await fetch(`${url}/manifest.webmanifest`)).ok,
    90_000,
  );
  return url;
}
