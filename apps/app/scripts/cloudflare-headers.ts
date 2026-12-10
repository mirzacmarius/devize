import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { securityHeaders } from "../worker/headers.ts";

/** Files in public/ without a hash in their name: cached for a day. */
const namedFiles = [
  "/fonts/*",
  "/icon-32.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable.png",
  "/apple-icon.png",
  "/manifest.webmanifest",
];

/**
 * Writes Cloudflare's _headers file next to the built app, and keeps Vite's
 * manifest (read by scripts/budgets.ts) out of what Cloudflare serves.
 * scripts/with-site.ts adds the website's rules after the build.
 *
 * Every file under /assets has a content hash in its name, so it may stay in
 * a browser's cache for a year. Cloudflare applies these rules only to files
 * that exist: a missing one reaches the Worker, which answers 404 with
 * no-store (worker/index.ts), so a browser never keeps a miss.
 */
export function cloudflareHeaders(): Plugin {
  return {
    name: "devize:cloudflare-headers",
    apply: "build",
    writeBundle(options) {
      if (this.environment.name !== "client" || !options.dir) return;
      const rules = [
        [
          "/*",
          // Not the app's noindex: the website's pages, served from the same
          // files, say themselves whether search engines may index them. The
          // app's own page has a robots tag, and the Worker adds the header.
          ...securityHeaders
            .filter(([name]) => name !== "X-Robots-Tag")
            .map(([name, value]) => `${name}: ${value}`),
        ],
        ["/assets/*", "Cache-Control: public, max-age=31536000, immutable"],
        ...namedFiles.map((path) => [
          path,
          "Cache-Control: public, max-age=86400, stale-while-revalidate=604800",
        ]),
      ];
      const text = rules
        .map(([path, ...headers]) =>
          [path, ...headers.map((header) => `  ${header}`)].join("\n"),
        )
        .join("\n\n");
      writeFileSync(join(options.dir, "_headers"), `${text}\n`);
      writeFileSync(join(options.dir, ".assetsignore"), ".vite\n");
    },
  };
}
