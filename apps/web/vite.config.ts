import babel from "@rolldown/plugin-babel";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { redact } from "@tanstack/redact/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { cloudflareHeaders } from "./scripts/cloudflare-headers.ts";
import { works } from "./src/content/works.ts";
import { appPaths } from "./src/lib/app-paths.ts";
import { notFoundPageHeader } from "./src/lib/not-found-page.ts";

// TanStack Redact renders the site in place of React DOM, with the same React
// imports. RENDERER=react-dom builds with React DOM, to compare the two.
const redactRenderer = process.env.RENDERER !== "react-dom";

const appPages = new Set<string>(Object.values(appPaths));

/** Stops the build on a VITE_ address that isn't one (src/env.ts). */
function checkAddresses(env: Record<string, string>) {
  for (const name of ["VITE_APP_URL", "VITE_SITE_URL"]) {
    const value = env[name];
    if (value && !/^https?:$/.test(URL.parse(value)?.protocol ?? "")) {
      throw new Error(
        `${name} must be an address such as https://devize.ro, not "${value}".`,
      );
    }
  }
}

// The whole site is written to HTML at build time and served as static files
// from Cloudflare (ADR 0054); nothing runs on a server. The build follows
// every link it writes and fails on one that leads nowhere.
export default defineConfig(({ mode }) => {
  checkAddresses(loadEnv(mode, import.meta.dirname, "VITE_"));
  return {
    server: { port: 3001 },
    preview: { port: 3001 },
    resolve: { tsconfigPaths: true },
    // Bundled, so Redact can take over the React imports of dependencies too.
    ssr: redactRenderer ? { noExternal: true } : {},
    plugins: [
      tanstackStart({
        prerender: {
          enabled: true,
          // /constructori is written as constructori.html, which Cloudflare
          // serves at /constructori, the address the canonical links name.
          autoSubfolderIndex: false,
          crawlLinks: true,
          failOnError: true,
          // A link to a section is its page, already written; /lucrari/ is
          // /lucrari. The app's pages, at the same address (ADR 0057), are
          // the app's to answer.
          filter: ({ path }) =>
            !path.includes("#") &&
            (path === "/" || !path.endsWith("/")) &&
            !appPages.has(path),
        },
        pages: [
          // The home page for someone signed in, whose "/" is the app.
          { path: "/home" },
          ...works.map((work) => ({ path: `/lucrari/${work.slug}` })),
          // Cloudflare answers an address with no file with 404.html.
          {
            path: "/404",
            prerender: {
              outputPath: "/404.html",
              headers: { [notFoundPageHeader]: "1" },
            },
          },
          { path: "/robots.txt" },
          { path: "/sitemap.xml" },
        ],
      }),
      viteReact(),
      babel({ presets: [reactCompilerPreset()] }),
      ...(redactRenderer ? [redact()] : []),
      cloudflareHeaders(),
    ],
  };
});
