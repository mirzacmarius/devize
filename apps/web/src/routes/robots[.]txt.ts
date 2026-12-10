import { createFileRoute } from "@tanstack/react-router";
import { absolute, indexable } from "@/lib/site-url";

// Written to robots.txt at build time. Off the site's own domain the site
// asks crawlers to stay away (lib/indexing.ts).
const body = indexable
  ? `User-Agent: *\nAllow: /\n\nSitemap: ${absolute("/sitemap.xml")}\n`
  : "User-Agent: *\nDisallow: /\n";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: () =>
        new Response(body, {
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }),
    },
  },
});
