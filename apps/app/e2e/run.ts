/**
 * The end-to-end tests: `bun run e2e` in apps/app. Arguments go to
 * Playwright, such as `bun run e2e estimate` or `bun run e2e --ui`.
 *
 * 1. A local Convex backend of the tests' own, empty (start/convex.ts).
 * 2. The app built against it and served by `wrangler dev`, Worker included
 *    (start/app.ts).
 * 3. Playwright, told the addresses and the backend's admin key.
 *
 * Everything listens on free ports and lives in e2e/.output, so runs on one
 * machine don't collide. Everything started stops when the tests end.
 *
 * `bun e2e/run.ts --serve` starts the backend and the app and keeps them
 * running, printing their addresses: with those set, `bunx playwright test`
 * runs the tests again at once, without building.
 */
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { buildApp, serveApp } from "./start/app";
import { setVariable, startConvex } from "./start/convex";
import { bunx, freePort, stopAll } from "./start/processes";

const app = path.resolve(import.meta.dirname, "..");
const output = path.join(import.meta.dirname, ".output");

async function main(): Promise<number> {
  await mkdir(output, { recursive: true });
  const [cloudPort, sitePort, appPort] = [
    await freePort(),
    await freePort(),
    await freePort(),
  ];
  const convexUrl = `http://127.0.0.1:${cloudPort}`;
  const appUrl = `http://127.0.0.1:${appPort}`;

  const started = Date.now();
  const seconds = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;
  const [backend] = await Promise.all([
    startConvex({ output, cloudPort, sitePort, appUrl }).then((backend) => {
      console.info(`Convex backend ready at ${backend.url} (${seconds()})`);
      return backend;
    }),
    buildApp(output, convexUrl).then(() =>
      console.info(`App built (${seconds()})`),
    ),
  ]);
  // Another run can still take the port during the build: then another one,
  // which the backend's links must then name.
  let servedUrl = appUrl;
  for (let attempt = 1; ; attempt++) {
    const port = attempt === 1 ? appPort : await freePort();
    try {
      servedUrl = await serveApp(output, port);
      break;
    } catch (error) {
      if (attempt === 3 || !String(error).includes("Address already in use")) {
        throw error;
      }
      console.info(`Port ${port} was taken meanwhile; trying another.`);
    }
  }
  if (servedUrl !== appUrl) {
    await setVariable(output, "SITE_URL", servedUrl);
  }
  console.info(`App served at ${servedUrl} (${seconds()})`);

  const addresses = {
    E2E_BASE_URL: servedUrl,
    E2E_CONVEX_URL: backend.url,
    E2E_CONVEX_ADMIN_KEY: backend.adminKey,
  };
  if (process.argv[2] === "--serve") {
    console.info(
      "Running until Ctrl-C. In another terminal, in apps/app:\n" +
        Object.entries(addresses)
          .map(([name, value]) => `export ${name}='${value}'`)
          .join("\n"),
    );
    return await new Promise<number>(() => {});
  }

  const [bun = "bun", ...x] = bunx;
  const playwright = spawn(
    bun,
    [...x, "playwright", "test", ...process.argv.slice(2)],
    {
      cwd: app,
      stdio: "inherit",
      env: { ...process.env, ...addresses },
    },
  );
  return await new Promise((resolve) => {
    playwright.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopAll();
    process.exit(130);
  });
}

main()
  .then((code) => {
    stopAll();
    process.exit(code);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    stopAll();
    process.exit(1);
  });
