import { defineConfig, devices } from "@playwright/test";

// The end-to-end tests (e2e/). Start them with `bun run e2e`, which starts
// the backend and the app first and passes their addresses here.
export default defineConfig({
  testDir: "./e2e",
  // Not *.test.ts or *.spec.ts: `bun test` runs those.
  testMatch: /.*\.e2e\.ts$/,
  outputDir: "./e2e/.output/results",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [
    [process.env.CI ? "line" : "list"],
    ["html", { outputFolder: "./e2e/.output/report", open: "never" }],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL,
    locale: "ro-RO",
    timezoneId: "Europe/Bucharest",
    // Traces cost a third of a run's time: E2E_TRACE=on records them.
    trace: process.env.E2E_TRACE === "on" ? "on" : "off",
    screenshot: "only-on-failure",
    launchOptions: {
      // Another Chromium than Playwright's own, such as a sandbox's.
      executablePath: process.env.E2E_CHROMIUM || undefined,
      // Without a UTF-8 locale, Chromium on Linux names a download
      // "download" when its name has letters like ș.
      env:
        process.platform === "linux" && !/utf-?8/i.test(process.env.LANG ?? "")
          ? { ...process.env, LANG: "C.UTF-8" }
          : undefined,
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
