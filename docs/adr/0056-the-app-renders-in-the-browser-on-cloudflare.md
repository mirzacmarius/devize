# The app renders in the browser, on Cloudflare

Superseded in part: ADR 0029 (instant navigations through Next.js). ADR 0052's BotID check stays for the copy on Vercel until it goes (ADR 0055).

Marius decided on 10 December 2026 to move Devize off Vercel to Cloudflare, and set how Devize front ends are built (his spec of 26 November): Vite, the React Compiler, TanStack Router with code loaded on intent, byte budgets that fail the build, and TanStack Redact as the renderer if it holds up against React DOM. The marketing site moved first (ADR 0054); Convex learned to serve a second copy of the app (ADR 0055). This moves the app in `apps/app`.

## How the app is built

- The app renders in the browser. Cloudflare serves its built files (`wrangler.jsonc`), and `index.html` for any page's address a browser opens; files and navigations cost nothing. Nothing renders on a server: every page was already a client component reading Convex, and what the server did (the sign-in check, the user and firms of the frame, the staff check of the admin pages) now happens in the browser.
- Pages stay where they were, moved from `src/app/[locale]/` to `src/pages/` (`[id]` folders became `$id`, route groups plain folders). `src/routes/` holds TanStack Router's file routes: each imports its page as the component, and the router plugin splits each page into its own chunk, loaded when a pointer rests on its link for 50 ms, on focus or on touch (`defaultPreload: "intent"`). The router's search is plain strings, so addresses read as before (`?view=own`).
- Convex's `useQuery` stays; TanStack Query, which the spec names, doesn't come in. Convex already keeps every query live and shared, and a second cache over it would hold the same data twice. A route's `loader` starts the queries its page can't open without, with `convex.prewarmQuery`: the frame's user, firms and staff check, and the Deviz, norm or producer of a page with an id. The page's own `useQuery` then finds the subscription already open. A page whose queries need the firm, or the address's filters, starts them when it renders.
- Signing in is Convex Auth's React client: tokens in `localStorage`, not cookies, so everyone signs in once more on the new copy. `src/routes/__root.tsx` sends anyone without a session to the sign-in page, which sends them back, except on the pages of `src/lib/public-paths.ts` (the sign-in page, the legal documents, an Ofertă's link). The guard waits for Convex to confirm the session, and runs again whenever someone signs in or out, in this tab or another. Google sends people back to the whole address they left from, which Convex accepts from `AUTH_REDIRECT_ORIGINS` (ADR 0055). Sign-in codes go out with Cloudflare Turnstile's token (`VITE_TURNSTILE_SITE_KEY`).
- next-international is replaced by a small runtime on the same dictionaries and the same `international-types` checks (`src/locales/client.ts`, `translate.ts`). A Vite plugin (`scripts/dictionary-scopes.ts`) reads each `useScopedI18n("scope")` and imports that scope's Romanian texts beside the code, so a page carries its own texts and no whole dictionary; English scopes load the first time someone who picked English needs them. The build fails on a scope that isn't written out. The language picked is kept in `localStorage`; `index.html` sets the theme and the page's `lang` before the first paint.
- A page whose address changes its id mounts afresh (`defaultRemountDeps`), as a Next.js page did. Next.js also kept a page someone left mounted but hidden, so Back found a form as it was left; the router unmounts it, and Back finds the page's scroll, not what was typed. Forms that replaced their own address so Back wouldn't return to them still do.
- Not found and failures: the root route shows "Pagina nu există" for an unknown address and a reload screen for anything unexpected; the Deviz, norm, producer and Ofertă pages keep their own error screens from their `error.tsx`.
- After a deploy, the chunks an open tab was built with are gone. When one fails to load, the tab loads its next page in full, from the new version (`src/router.tsx`).
- Error reports load `@sentry/react` only when `VITE_SENTRY_DSN` is set, after the page is idle, with the same scrubbing as before.
- The icons Next drew at request time are PNG files in `public/`, with `manifest.webmanifest`.

## The Worker

Cloudflare tells a browser opening a page (`Sec-Fetch-Mode: navigate`) from every other request. With a Worker present, a navigation to an address with no file gets `index.html` without running it, and any other request with no file runs the Worker (`worker/index.ts`), which:

- answers a missing script or file with 404 and `no-store`. Otherwise Cloudflare's single-page fallback would answer it with `index.html` under `/assets/*`'s year-long immutable header, and a browser would keep a page under a script's name;
- answers a page's address asked for by something that isn't a browser's navigation, such as curl, with `index.html`, if it accepts HTML;
- answers an Ofertă's link to a link preview (a chat's, an email's) with the page naming the firm, from Convex's HTTP query API, given 1.5 s;
- answers `/api/client-address` with the address Cloudflare saw, which the Ofertă page asks for when its accept form opens and keeps with the signature (ADR 0038). A browser opening an Ofertă's link gets the plain `index.html`, so the address can't travel in the page as it did on Vercel.

`run_worker_first` stays off: listing even one path there turns off the navigation check for every request, and missing scripts would get `index.html` again. Everything else reads `_headers`, written by the build: the security headers, the year-long cache for `/assets/*`, a day for the icons and fonts, and `Referrer-Policy: no-referrer` for Ofertă links. The Worker adds the security headers to what it answers itself, which `_headers` doesn't reach. Every page sends `X-Robots-Tag: noindex`.

## Deploying

Workers Builds builds the app from GitHub (README, "Deployment"): `convex deploy` pushes the Convex functions with the deploy key of the build, production's for `main` and a preview key for other branches, then builds the app against that deployment (`VITE_CONVEX_URL`). The app names its deployment from Workers Builds' own variables (`VITE_DEPLOYMENT`): previews hide Google sign-in, which needs a fixed address.

## React DOM, not Redact

The same commit built both ways (`RENDERER=redact`), each served the way Cloudflare serves it, with Brotli, against a local Convex backend, on a phone profile (150 ms latency, 1.6 Mbps, CPU slowed 4×). Eight interleaved runs each, medians:

|                                                                | React DOM | Redact   |
| -------------------------------------------------------------- | --------- | -------- |
| Entry script (Brotli)                                          | 149.0 kB  | 111.6 kB |
| Sign-in page shown, cold                                       | 1884 ms   | 1630 ms  |
| A Deviz shown, cold, signed in                                 | 5060 ms   | 4754 ms  |
| Sidebar link to Catalog, pointer resting first, to its heading | 256 ms    | 311 ms   |
| Typing in the catalog's search, slowest key event              | 24 ms     | 108 ms   |

Redact opens the app 250 to 300 ms sooner, but every key typed into a filter takes four times as long to handle, and a link 55 ms longer. The spec ships Redact only if interactions hold. The app is forms and filters, opened once and used for hours, so it ships with React DOM. The marketing site, which lives on its cold entry, stays on Redact (ADR 0054).

## Budgets

`scripts/budgets.ts` runs after every build, with the spec's budgets in Brotli: 150 kB of script on a page's cold entry, 50 kB of it beyond the entry every page loads, 20 kB of CSS. It reads the Vite manifest: the entry, the chunks of the page's route and of the layouts around it, and what those import statically.

No page fits yet. With React DOM the entry alone is 149 kB; the app's frame adds about 75 kB to every page inside it (menus, the new-Deviz dialog, the firm form and their pieces, loaded with the frame), and a Deviz's page about 240 kB on its own. Bringing them under is its own work, one group per change: load the frame's dialogs and menus on intent, then split the Deviz page, then shrink the entry. Until then `scripts/budgets-over.json` lists each page with what it weighed when the app moved, plus 2 kB: a page may not grow past that, and any new page keeps to the budgets. CSS fits everywhere (16.1 kB).

## Consequences

- The `devize` Vercel project can't build the app any more. It keeps serving its last deployment, and Convex serves both copies (ADR 0055), until Marius has checked the Cloudflare one and removes it.
- Vercel's build of `main` deployed Convex's functions to production; from now on Workers Builds does, once Marius has set it up for `devize-app`. Until then, merges to `main` don't reach production Convex.
- Everyone signs in once more on the new copy, and the language picked there starts in Romanian.
- The privacy policy and the data processing agreement name Cloudflare beside Vercel.
- `vite dev` serves the app on port 3000 against the Convex deployment in `apps/app/.env.local` (`VITE_CONVEX_URL`, written by `bun run setup`).
