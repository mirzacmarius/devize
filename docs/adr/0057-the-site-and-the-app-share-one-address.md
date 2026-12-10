# The site and the app share one address

Superseded in part: ADR 0054 (the site as its own Worker, `devize-web`) and ADR 0056's Worker section (navigations answered by Cloudflare's single-page fallback, `run_worker_first` off, `Referrer-Policy` for Ofertă links from `_headers`).

Marius asked on 10 December 2026 for the website and the app in one place: at `/`, someone signed in sees the app and everyone else the website, which stays at `/home` for those signed in. Until Devize has a domain, that place is the `devize-app` Worker's address.

## How

- **One Worker, two builds.** `apps/web` is still TanStack Start written to HTML at build time (ADR 0054) and `apps/app` still renders in the browser (ADR 0056). The app's build ends with `scripts/with-site.ts`, which moves the app's `index.html` to `app-shell.html` and copies the website's pages and files beside the app's. A file both have must be the same bytes (the fonts are); any other clash stops the build. The website's `404.html` stays out. The app depends on `@devize/web`, so `bun run build --filter=@devize/app` from the root builds the website first; Workers Builds runs that inside `convex deploy`.
- **Who sees what at `/`.** The session lives in `localStorage` (ADR 0056), where the Worker can't see it. The app keeps a cookie, `devize-session=1`, in step with Convex Auth (`src/lib/session-hint.ts`, from `AuthBridge`): it carries no token and lets nobody in. `run_worker_first: ["/"]` runs the Worker for `/` alone. With the cookie, or with Google's `?code=` (Google sends people back to `/` before the app has set it), it serves the app; otherwise the website's home page, which is what search engines get. Both answers carry `Cache-Control: no-cache` and `Vary: Cookie`. A stale cookie opens the app, whose guard sends to the sign-in page, and the app clears it.
- **`/home`** is the same home page, written by the website's build, with `/` as its canonical address. The website's links to `/` load the page in full when the cookie is there, so the Worker can open the app; its "Intră în aplicație" leads to `/login`, which sends someone signed in on to `/`.
- **Every other address.** The website's pages are files, served by Cloudflare without the Worker. `not_found_handling` is off: an address with no file reaches the Worker, which gives a page's address the app (`app-shell.html`), a missing file 404 with `no-store`, an Ofertă's link to a browser the app at once with `Referrer-Policy: no-referrer` and to a link preview the page naming the firm, and `/api/client-address` as before. The single-page mode can't be kept: listing `/` in `run_worker_first` turns off its navigation check, and it would answer missing scripts with a page again.
- **Headers.** `_headers` holds the app's rules plus the website's cache rules for its named files. `/*` no longer sends the app's `noindex`: the website's pages carry their own robots tag (off the site's own domain), the app's page has one in `index.html`, and the Worker adds `X-Robots-Tag: noindex, nofollow` to the app it serves.
- **Links.** Without `VITE_APP_URL`, the website's links into the app are paths on its own address (`src/lib/app-paths.ts`), which its build leaves to the app. `VITE_SITE_URL` is set on `devize-app`'s build for canonical links and the sitemap.

## Consequences

- Every app page's full load and `/` run the Worker; the website's pages, scripts and images don't. That is a few requests per visit, well inside Workers' free requests.
- The `devize-web` Worker is no longer needed. It keeps serving its last copy until Marius removes it.
- The privacy policy names the new cookie.
