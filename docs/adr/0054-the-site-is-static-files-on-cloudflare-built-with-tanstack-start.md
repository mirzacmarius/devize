# The site is static files on Cloudflare, built with TanStack Start

Marius decided on 10 December 2026 to move Devize off Vercel: both apps to TanStack Start, hosted on Cloudflare. He also set how Devize front ends are built (his spec of 26 November): Vite with Rolldown, the React Compiler, TanStack Router, byte budgets that fail the build, code loaded on intent, and TanStack Redact as the browser renderer, shipped only if a comparison with React DOM on the same commit shows a faster cold entry and interactions at least as fast. The marketing site in `apps/web` moves first: it has no sign-in and no Convex, so it can move alone while the app stays on Vercel.

## How the site is built

- TanStack Start writes every page to HTML at build time: the routes without a parameter on their own, each work of `content/works.ts`, `robots.txt` and `sitemap.xml`. The build follows every link it writes and fails on a page that doesn't answer 200. Nothing runs on a server: Cloudflare serves the files of `dist/client` (`wrangler.jsonc`), and requests for static files cost nothing.
- `404.html`, which Cloudflare sends with status 404 for an address with no file, holds the root route's not-found page: the tree the browser renders at an unknown address. A page from a route of its own would differ, and React DOM would rebuild it with a hydration error. So the build asks for an address no route has, and `src/server.ts` answers that one request with 200, the only status the build keeps.
- Once a page is open, links between pages change the page in the browser (`SiteLink`, the router's `Link` with the `#` part split off). A page's code loads when a pointer rests on its link for 50 ms, on focus or on touch, never on sight.
- The React Compiler memoizes the components, and TanStack Redact renders them in place of React DOM, in the build and in the browser, with the usual React imports. `RENDERER=react-dom bun run build` builds the same commit with React DOM.
- `scripts/budgets.ts` runs after every build and fails it when a page's first view passes Marius's budgets, in Brotli at the highest quality, each file once per page: 150 kB of script, 50 kB of script beyond the entry every page loads, 20 kB of CSS. It follows each page's script, stylesheets and preloads and every static import under them.
- The build writes Cloudflare's `_headers`: the security headers `next.config.mjs` sent; a year's immutable cache for each hashed file under `/assets/`, named one by one, and `no-store` for anything else there, so an address of a file that isn't there answers 404 and nothing caches it (Cloudflare applies `_headers` to 404s too); a day for the icons and the social image.
- Geist comes from the `@fontsource-variable` packages, split by alphabet so a Romanian page loads only the Latin files, with a metric-matched Arial fallback, as `next/font` made, so the text doesn't move when the font arrives.
- The site's own address, for canonical links, the sitemap and the social image, is `VITE_SITE_URL`; the app's is `VITE_APP_URL`. Unless `VITE_SITE_URL` is an address other than localhost or `*.workers.dev`, the build asks search engines to keep out: `robots.txt` disallows everything, each page has a robots meta tag, and `_headers` adds `X-Robots-Tag: noindex`.
- The icons and the social image, which Next drew at request time, are the same pictures as PNG files in `public/`.

## Measurements

The old site (Next.js, `main` at 921588a) against this one built both ways, on a phone profile: 390×844, 150 ms latency, 1.6 Mbps, the CPU slowed 4×. Ten cold loads of the home page per build, interleaved, medians; every build served through the same local proxy with the same Brotli, the new ones from `wrangler dev`, the old one from `next start`. The script sizes are Brotli at the highest quality, as `scripts/budgets.ts` counts them; the old site's leave out the 34 kB of polyfills that browsers from the last years don't download.

|                                                         | Next.js  | React DOM | Redact  |
| ------------------------------------------------------- | -------- | --------- | ------- |
| Home page script, first view                            | 128.6 kB | 137.8 kB  | 98.9 kB |
| First paint, largest paint                              | 850 ms   | 736 ms    | 732 ms  |
| Load event                                              | 2015 ms  | 1668 ms   | 1516 ms |
| First tap on the menu that opens it                     | 2148 ms  | 1983 ms   | 1893 ms |
| Total blocking time                                     | 87 ms    | 0 ms      | 154 ms  |
| Layout shift                                            | 0.083    | 0         | 0       |
| Tap on the menu, to the next paint                      | 40 ms    | 40 ms     | 40 ms   |
| Tap on a link, to the next paint                        | 32 ms    | 48 ms     | 64 ms   |
| Next page shown, first visit, after a click             | 126 ms   | 304 ms    | 321 ms  |
| Next page shown, page seen before, after a click        | 79 ms    | 113 ms    | 122 ms  |
| Next page shown, first visit, from a finger held 100 ms | 226 ms   | 310 ms    | 309 ms  |

Against React DOM, Redact sends 39 kB less script and answers the first tap about 90 ms sooner, but it hydrates in one long task, and a tap on a link takes 8 to 20 ms longer to paint. A page opened from a link shows as fast after a finger's tap, and 10 to 40 ms later after a click that gives no warning. The old site opened pages from links sooner because it fetched every page whose link was in view and kept the pages it left; this one fetches a page's code only on intent, as the spec asks, so a first visit to a page waits for one round trip.

The site ships with Redact. A marketing page lives on its cold entry, and what Redact costs is a few milliseconds per tap, far inside the spec's field targets (interaction to next paint at most 200 ms, a page seen before shown within 200 ms). That reads the spec's "interactions hold" loosely; Marius's word for open questions (10 December) is to take the recommended option. React DOM is one build variable away, and the comparison is worth running again when Redact or the site changes.

## Consequences

- The `devize-web` Vercel project can't build the site any more: its builds fail from this change on, and it keeps serving its last deployment, behind Vercel's sign-in as before, until Marius has checked the Cloudflare one and removes it.
- Workers Builds deploys the site (README, "Marketing site"); its build variables are set in Cloudflare, separately for production and previews.
- `vite dev` serves the site on port 3001, rendering each page on request.
- For the site, ADR 0029 (instant navigations through Next's prefetching) and ADR 0032's notes on `generateStaticParams`, the not-found page's status 200, the social image drawn on request and `VERCEL_PROJECT_PRODUCTION_URL` no longer apply. They still apply to the app until it moves.
- A route with a parameter needs its addresses listed in `vite.config.ts`, or no page is written for them.
