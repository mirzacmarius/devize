# End-to-end tests run the built app against a local Convex

Marius asked on 10 December 2026 for Playwright tests of the app's main flows, and his front-end spec (ADR 0056) asks for replays of a cold entry, warm navigation and typing while a list filters. The unit tests (`convex-test`) check the Convex functions one by one; nothing checked the app as a person uses it, in a browser, against a real backend.

## How

- **`bun run e2e` in `apps/app`** (`e2e/run.ts`) starts everything the tests need and stops it after: a local Convex backend of their own, the website and the app built against it and put together as `bun run build` does (`scripts/with-site.ts` takes the build's folder), served by `wrangler dev` with the app's Worker (`wrangler.jsonc`), then Playwright. Every server listens on a free port and keeps its files in `e2e/.output` (ignored by git), so runs on one machine don't collide. `bun e2e/run.ts --serve` keeps the backend and the app running and prints their addresses, for running single tests again at once.
- **The backend** is `convex dev` in Convex's anonymous agent mode, in a project of its own (`e2e/.output/backend`, whose `convex` folder links to `packages/backend/convex`), so it never touches a developer's `.env.local` or deployment. It gets fresh Convex Auth keys and `TURNSTILE_CHECK=off`; Resend has no key, so no email can leave.
- **Signing in without email.** Tests that aren't about signing in start with a session: `e2e/support/backend.ts` creates the account and the session with Convex Auth's internal `auth:store`, called with the backend's admin key, and puts the tokens where Convex Auth's React client reads them, with the `devize-session` cookie of ADR 0057. Each test gets a new person with a new firm (fixtures in `e2e/support/test.ts`), so tests run side by side. The sign-in tests go through the real form: the test answers only the request for a code on Convex's WebSocket, and plants a code it knows where Convex Auth would look for the one it emails; checking the code is the real backend's.
- **What they cover**: signing in with a code, a wrong code, back to the page asked for, signing out; the sign-up steps (username, firm, terms); `/` as the website or the app (ADR 0057); a firm's norm from the catalog into a Deviz with the Recapitulație after each change; the Deviz as PDF and Excel and the official forms (C5–C9, F1–F3); an Ofertă's link, its link preview, signing it on a phone and the firm's preview; the advance and final invoices, from the firm's details in Setări to both issued. Data is made up, like every fixture in this public repository.
- **Replays** (`e2e/performance.e2e.ts`) time in the page, without Playwright's polling: the Devize list's rows after a cold entry (target 2.5 s), a page already visited after the click (200 ms) and the slowest key press while the list searches (200 ms, as INP). Each test notes its numbers in the report. `E2E_THROTTLE=1` replays them on the spec's slow phone (150 ms more per request, 1.6 Mbps, CPU 4× slower), where only the input target holds: `wrangler dev` doesn't compress what it serves as Cloudflare does, so a throttled cold entry here is slower than the real one.
- **In CI.** `.ci/factory.json` runs them as the `e2e` check, after installing Playwright's headless Chromium (cached after the first run on each machine). Heavy's plan of a gate sums the checks' `seconds`, which must stay within 300 s; those numbers are a plan, not a limit (a check may run an hour), so the other checks' numbers were lowered to their real times to make room.

## What they found

Three bugs that kept a new firm from issuing its first invoice, fixed in PR 92: the issue dialog asked for series DVZ, which the server refused while the firm had no series; a draft kept the firm's details from when it was made, so details filled in afterwards never cleared its checks; and Setări → Firmă showed a CUI typed with "RO" as unsaved after saving it.

On the slow phone, unthrottled numbers aside, a cold entry to the Devize list took about 3.6 s with uncompressed scripts, and going back to an already visited page about 230 ms, just over the 200 ms target.

## Consequences

- A gate run takes about as long as the end-to-end tests, about a minute; the first run on a machine also downloads Chromium, Convex's local backend and Wrangler.
- A test that breaks blocks every pull request, like any other check: fix it or the app, don't skip it.
- Tests read the interface by its roles and Romanian names, so renaming a button or a heading means changing the test that reads it.
