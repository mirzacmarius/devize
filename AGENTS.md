## About Devize

Devize builds construction estimates (devize) for the Romanian market: manufacturers publish deviz norms for their own products, material prices come from the big DIY retailers, and contractors build estimates and the official tender forms with AI help.

- Product spec and data model: [Devize – Specificație și model de date](https://claude.ai/artifact/SW88m78gjjRv75nTM6hH2Y)
- Domain terms: `GLOSSARY.md`. Use its words in code, UI and docs.
- Decisions: `docs/adr/`. Read the ones that touch the area you work in.

## Working here

- Work in your own git worktree or branch: another agent session may be using this checkout.
- Before pushing, run what CI runs: `bun run lint`, `bun run format:check`, `bun check` (type check), `bun run test`, `bun run build`, and `bun run e2e` in `apps/app` when you change the app or its Convex functions. `bun install` turns on hk's Git hooks (`hk.pkl`, ADR 0071): pre-commit formats and lints the staged files, and pre-push runs lint, format, types and the tests the push can reach.
- When you fix a failing test, add its row to `docs/test-failures.md` (until 25 December 2026): caught regression, change detector or test bug.
- The end-to-end tests (`apps/app/e2e`, ADR 0066) drive the built app in Chromium against a local Convex backend of their own. A change to a flow they cover (signing in, onboarding, catalog → Deviz, documents, Ofertă, invoices) updates its test in the same pull request. Tests find things by role and Romanian name, as a person would; set up data through `e2e/support/backend.ts`, not by clicking through pages the test isn't about.
- CI is heavy on Marius's Mac (ADR 0053). It runs the checks of `.ci/factory.json` on each open PR into `main` and posts the commit status `ci-cd/gate`: read it with `gh api repos/mirzacmarius/devize/commits/<sha>/status`. A new check goes in `.ci/factory.json`, and runs through `.ci/run.sh`, which shares one Turbo cache between checks (ADR 0067). A PR that touches no code runs `lint` alone. A `pending` that lasts means the Mac is asleep or off: say so instead of waiting. Moving `packageManager` to another Bun needs `.ci/setup-mac.sh` run again on the Mac, with heavy's other machines switched on.
- The interface is Romanian first. Every string lives in `apps/app/src/locales/ro.ts`, with the English in `en.ts` under the same keys (typecheck fails otherwise). Write Romanian with comma-below diacritics (ș, ț), not cedillas (ş, ţ).
- The app (`apps/app`) renders in the browser (ADR 0056): Vite, TanStack Router and Convex. A page lives in `src/pages/…/page.tsx`; its route in `src/routes/` imports it and, for data the page can't open without, starts the Convex query in its `loader` with `convex.prewarmQuery`. Pages read the address with `useRouteParam` and `useSearchParams`, link with `@/components/link`, and navigate with `useRouter` from `@/lib/navigation`. Every page but those in `src/lib/public-paths.ts` needs a session. Translations come from `@/locales/client`; `useScopedI18n` takes its scope written out, and the build ships with each module only the Romanian texts its `t` calls name (ADR 0063): keep `t` in a `const` and call it with a written key, a template or a condition, since a `t` passed on or called any other way brings its whole scope.
- The app's build fails when a page passes its byte budget (`apps/app/scripts/budgets.ts`); the pages that were over when it moved may not grow (`budgets-over.json`). Load what a page doesn't show at first on intent: a dialog through `onIntentDialog` from `@/components/on-intent`, with its `intent` props on the trigger (ADR 0063). `RENDERER=redact` builds the app with TanStack Redact instead of React DOM, to compare the two (ADR 0056).
- `packages/ui`'s popups (dialog, sheet, dropdown menu, tooltip, select) run on UI-SDK, whose code loads on intent from `components/overlays/` (ADR 0060). Import only the public modules from the app, never `overlays/*`, and write a select's `SelectItem`s inside its `Select`, which reads their text to show the value before the list loads.
- The marketing site (`apps/web`) is TanStack Start, written to static HTML at build time (ADR 0054) and served as files by the app's Worker, at the app's address (ADR 0057): `/` is the app for someone signed in and the site for everyone else, and the site stays at `/home`. `bun run build --filter=@devize/app` from the root builds both and puts them together. A link from the site to an app page goes through `src/lib/app-paths.ts`, which the site's build leaves to the app. Every route without a parameter is written; a route with one only for the addresses `vite.config.ts` lists. Links between its pages are `SiteLink`. Its build fails when a page passes its byte budget (`scripts/budgets.ts`). `RENDERER=react-dom` builds it with React DOM instead of TanStack Redact, to compare the two.
- `packages/backend/convex/_generated` is committed. After changing Convex functions or the schema, regenerate it with `bunx convex dev` (or `bun run setup`) and commit the result.
- Every Convex function that touches a firm's data checks membership first, with `requireMember` or `requireFirmDoc` from `convex/lib/access.ts`, and reports another firm's rows as not found. Errors people see are `ConvexError`s with a `code` from `convex/lib/errors.ts`, which the interface translates.
- A function that takes a storage id from the client claims it with `unclaimedUpload` from `convex/accounts/files.ts`. Members see their firm's storage ids, so an id alone must never be enough to show, attach or delete a file.
- Files nobody keeps are deleted within hours (`convex/accounts/uploads.ts`, ADR 0045). A new field that keeps a file, or a new place that makes or claims one, needs its check there first; `accounts/uploads.test.ts` fails until it has one.
- Convex functions are tested in memory with `convex-test` under `bun test`: start from `setup()` and `signIn()` in `convex/test.helper.ts`. Test files and helpers have two dots in their names, so Convex never deploys them.
- The repository is public and producers' norms are copyrighted. Never commit a producer's norm documents, data sheets or data extracted from them; they reach the database only through the app: the super-admin import, or the producer's own firm writing its norms. Tests use made-up norms.
- Bun installs one hoisted `node_modules` (see `bunfig.toml`). When something behaves differently than in CI, reinstall with `rm -rf node_modules && bun install`.
- A red or stuck `ci-cd/gate` ends with a code (ADR 0065): `HV-2xx` is your change (`HV-201` a check failed, `HV-211` it timed out, `HV-221` passed on retry, a flaky test), `HV-1xx` is the CI Mac (`HV-102` no host answered: it is asleep or off, so say so instead of changing code). On a red PR the gate keeps one comment with the end of each failing check's log: read it with `gh api repos/mirzacmarius/devize/issues/<pr>/comments` and fix from there.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend, in `packages/backend`.

When working on Convex code, **always read
`packages/backend/convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

<!-- convex-ai-end -->
