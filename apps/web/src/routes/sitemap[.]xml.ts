import { createFileRoute } from "@tanstack/react-router";
import { works } from "@/content/works";
import { absolute } from "@/lib/site-url";

const pages = [
  "/",
  "/constructori",
  "/producatori",
  "/preturi",
  "/intrebari-frecvente",
  "/lucrari",
  ...works.map((work) => `/lucrari/${work.slug}`),
];

// Written to sitemap.xml at build time.
const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((path) => `<url>\n<loc>${absolute(path)}</loc>\n</url>`).join("\n")}
</urlset>
`;

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () =>
        new Response(body, {
          headers: { "Content-Type": "application/xml; charset=utf-8" },
        }),
    },
  },
});
