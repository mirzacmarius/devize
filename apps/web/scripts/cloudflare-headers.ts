import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { isIndexable } from "../src/lib/indexing.ts";

/**
 * Sent with every response: the site is never shown in another site's frame,
 * the browser takes a file as the type it's served as, and a link to another
 * site learns only where it came from.
 */
const securityHeaders = [
  "Content-Security-Policy: frame-ancestors 'self'",
  "X-Frame-Options: SAMEORIGIN",
  "X-Content-Type-Options: nosniff",
  "Referrer-Policy: strict-origin-when-cross-origin",
  "Permissions-Policy: camera=(), microphone=(), geolocation=()",
];

/** Files in public/ without a hash in their name: cached for a day. */
const namedImages = ["/icon.png", "/apple-icon.png", "/opengraph-image.png"];

/** Cloudflare reads at most this many rules from _headers. */
const maxRules = 100;

/**
 * Writes Cloudflare's _headers file next to the built site.
 *
 * Every file under /assets has a content hash in its name, so it may stay in
 * a browser's cache for a year. Cloudflare applies a path rule to a 404 as
 * well, so `/assets/*` can't simply be marked immutable: a browser that asked
 * for a file a moment before a deploy reached it would keep the 404 for a
 * year. Instead `/assets/*` is `no-store` and each file that exists gets its
 * own immutable rule.
 */
export function cloudflareHeaders(): Plugin {
  let indexable = false;
  return {
    name: "devize:cloudflare-headers",
    apply: "build",
    configResolved(config) {
      indexable = isIndexable(config.env.VITE_SITE_URL);
    },
    writeBundle(options, bundle) {
      if (this.environment.name !== "client" || !options.dir) return;
      const hashed = Object.keys(bundle)
        .filter((file) => file.startsWith("assets/"))
        .sort();
      const rules = [
        [
          "/*",
          ...securityHeaders,
          ...(indexable ? [] : ["X-Robots-Tag: noindex"]),
        ],
        ["/assets/*", "Cache-Control: no-store"],
        ...hashed.map((file) => [
          `/${file}`,
          "! Cache-Control",
          "Cache-Control: public, max-age=31536000, immutable",
        ]),
        ...namedImages.map((path) => [
          path,
          "Cache-Control: public, max-age=86400, stale-while-revalidate=604800",
        ]),
      ];
      if (rules.length > maxRules) {
        throw new Error(
          `_headers would have ${rules.length} rules and Cloudflare reads only ${maxRules}: ` +
            `the build made ${hashed.length} files under /assets, each with its own cache rule. ` +
            "Merge small chunks (build.rolldownOptions.output.advancedChunks) or serve the " +
            "misses from a Worker that answers 404 with no-store.",
        );
      }
      const text = rules
        .map(([path, ...headers]) =>
          [path, ...headers.map((header) => `  ${header}`)].join("\n"),
        )
        .join("\n\n");
      writeFileSync(join(options.dir, "_headers"), `${text}\n`);
    },
  };
}
