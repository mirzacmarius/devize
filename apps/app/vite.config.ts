import babel from "@rolldown/plugin-babel";
import { redact } from "@tanstack/redact/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { appFrameImport } from "./scripts/app-frame-import.ts";
import { cloudflareHeaders } from "./scripts/cloudflare-headers.ts";
import { dictionaryScopes } from "./scripts/dictionary-scopes.ts";
import { entryShared } from "./scripts/entry-shared.ts";
import { preloadDeps } from "./scripts/preload-deps.ts";

// React DOM renders the app. TanStack Redact loads 37 kB less and shows the
// first page about 250 ms sooner on a slow phone, but typing in a filter took
// 108 ms per key against 24 ms (ADR 0056), and the app is forms and filters:
// Marius's spec ships Redact only if interactions hold. RENDERER=redact
// builds the same code with Redact, to compare again.
const redactRenderer = process.env.RENDERER === "redact";

/**
 * The Convex deployment the build talks to, which `convex deploy` passes as
 * VITE_CONVEX_URL.
 */
function convexUrl(env: Record<string, string>): string {
  const value = env.VITE_CONVEX_URL;
  if (!value || !/^https?:$/.test(URL.parse(value)?.protocol ?? "")) {
    throw new Error(
      `VITE_CONVEX_URL must be the Convex deployment's address, such as https://happy-animal-123.convex.cloud, not "${value ?? ""}". bun run setup writes it to apps/app/.env.local.`,
    );
  }
  return value;
}

/**
 * Workers Builds names the deployment: production builds main, previews the
 * other branches. Anything else is a laptop or CI.
 */
function deployment(): "production" | "preview" | "development" {
  if (!process.env.WORKERS_CI) return "development";
  return process.env.WORKERS_CI_BRANCH === "main" ? "production" : "preview";
}

// The app is client-rendered: Cloudflare serves its files, and a small Worker
// answers the Ofertă links and missing files (worker/index.ts, ADR 0056).
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, import.meta.dirname, "VITE_");
  const url = command === "build" ? convexUrl(env) : env.VITE_CONVEX_URL;
  const preload = preloadDeps();
  return {
    server: { port: 3000 },
    preview: { port: 3000 },
    resolve: { tsconfigPaths: true },
    define: {
      "import.meta.env.VITE_CONVEX_URL": JSON.stringify(url ?? ""),
      "import.meta.env.VITE_DEPLOYMENT": JSON.stringify(deployment()),
    },
    build: {
      // Which chunk each route loads, for scripts/budgets.ts.
      manifest: true,
      // Browsers from the last two years, so modern CSS and JS ship as written.
      target: ["chrome120", "edge120", "firefox121", "safari17"],
      cssTarget: ["chrome120", "edge120", "firefox121", "safari17"],
      // What an `import()` downloads with the file it asks for, less what the
      // asking file loaded already (scripts/preload-deps.ts).
      modulePreload: { resolveDependencies: preload.resolveDependencies },
      rolldownOptions: {
        // A file is named by its hash alone. Files name each other wherever
        // one imports another, and in what an `import()` downloads with its
        // file: readable names there cost every page about 1.3 kB of Brotli
        // (byte budgets, ADR 0063). The build's .vite/manifest.json says
        // which source each file holds.
        output: {
          entryFileNames: "assets/[hash].js",
          chunkFileNames: "assets/[hash].js",
          assetFileNames: "assets/[hash][extname]",
        },
      },
    },
    plugins: [
      tanstackRouter({
        target: "react",
        autoCodeSplitting: true,
        routesDirectory: "./src/routes",
        generatedRouteTree: "./src/routeTree.gen.ts",
      }),
      dictionaryScopes(),
      viteReact(),
      // The React Compiler is most of the build's time, so Babel runs in
      // worker threads (up to 4): 18.2–18.9 s → 12.9–13.8 s on 4 cores, the
      // same files byte for byte.
      babel({ presets: [reactCompilerPreset()], parallel: true }),
      ...(redactRenderer ? [redact()] : []),
      cloudflareHeaders(),
      appFrameImport(),
      entryShared(),
      preload.plugin,
      {
        // The Worker reads which Convex deployment to ask about an Ofertă
        // from the page it serves (worker/index.ts).
        name: "devize:convex-url",
        transformIndexHtml: () => [
          {
            tag: "meta",
            attrs: { name: "devize:convex-url", content: url ?? "" },
            injectTo: "head",
          },
        ],
      },
    ],
  };
});
