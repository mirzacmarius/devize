# Devize

Devize de construcții cu norme de la producători și prețuri la zi din magazine.

Devize is a web app, installable as a PWA, for construction estimates (devize) in Romania. Manufacturers publish deviz norms for their own products, material prices come from the big DIY retailers, and contractors build estimates and the official tender forms with AI help.

- Product spec and data model: [Devize – Specificație și model de date](https://claude.ai/artifact/SW88m78gjjRv75nTM6hH2Y)
- Domain terms: [GLOSSARY.md](GLOSSARY.md)
- Decisions: [docs/adr](docs/adr)

## Stack

- [Convex](https://convex.dev): database, server functions, file storage, scheduled jobs and sign-in with [Convex Auth](https://labs.convex.dev/auth)
- React 19 and the React Compiler, built by [Vite](https://vite.dev) and served by [Cloudflare](https://developers.cloudflare.com/workers/static-assets/):
  - the app, rendered in the browser by React DOM, with [TanStack Router](https://tanstack.com/router)
  - the marketing site, [TanStack Start](https://tanstack.com/start) written to static HTML and rendered by [TanStack Redact](https://github.com/TanStack/redact)
- [Tailwind CSS](https://tailwindcss.com) and [shadcn/ui](https://ui.shadcn.com) components
- Romanian (default) and English, each page shipping only its own texts (`docs/adr/0056`)
- The [Claude API](https://docs.claude.com) for the admin panel's manufacturer research and norm imports
- [Sentry](https://sentry.io) for error reports, optional
- [Turborepo](https://turbo.build), [Bun](https://bun.sh) and [Biome](https://biomejs.dev)

It started from the [Convex v1 template](https://github.com/get-convex/v1); see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Directory structure

```
.
├── apps
│   ├── app              # The product (Vite + TanStack Router), on port 3000
│   └── web              # Marketing site (TanStack Start), on port 3001
├── packages
│   ├── backend          # Convex schema, functions and auth
│   └── ui               # Shared UI components and Tailwind config
├── tooling
│   └── typescript       # Shared TypeScript configs
└── docs
    └── adr              # Architecture decision records
```

## Getting started

You need [Bun](https://bun.sh/docs/installation) 1.4.5, a [Convex](https://dashboard.convex.dev) account and a [Resend](https://resend.com) account, which sends the sign-in codes. Google sign-in is optional.

1. Install dependencies:

   ```bash
   bun install
   ```

2. Create your Convex dev deployment and link the app to it:

   ```bash
   bun run setup
   ```

   This runs `convex dev --once` in `packages/backend`, which asks you to log in and pick a project the first time, then writes `VITE_CONVEX_URL` into `apps/app/.env.local`.

3. Set up Convex Auth's keys on the deployment, with `http://localhost:3000` as the site URL:

   ```bash
   cd packages/backend && bunx @convex-dev/auth
   ```

4. Set up email sign-in: people type the address, then the 8-digit code Devize emails them. Create an API key in Resend and store it on the deployment (the command asks for the key, so it stays out of your shell history):

   ```bash
   cd packages/backend
   bunx convex env set AUTH_RESEND_KEY
   ```

   Until you verify a domain in Resend, codes only reach the address of your Resend account. Once one is verified, set the sender, for example `bunx convex env set AUTH_EMAIL_FROM 'Devize <cont@devize.ro>'`.

   A code goes out only with a token from an invisible Cloudflare Turnstile widget, which Convex checks with `TURNSTILE_SECRET_KEY` (`docs/adr/0055`). Your laptop has none, so turn the check off on your development deployment: `bunx convex env set TURNSTILE_CHECK off`.

5. Optionally, set up Google sign-in. In the Google Cloud console, create an OAuth client with `http://localhost:3000` as an authorized JavaScript origin and your deployment's HTTP Actions URL plus `/api/auth/callback/google` as the redirect URI, for example `https://happy-animal-123.convex.site/api/auth/callback/google`. Then store its credentials on the deployment:

   ```bash
   cd packages/backend
   bunx convex env set AUTH_GOOGLE_ID <client id>
   bunx convex env set AUTH_GOOGLE_SECRET <client secret>
   ```

6. Start everything:

   ```bash
   bun dev
   ```

   The app runs on http://localhost:3000 and the marketing site on http://localhost:3001. `bun dev:app`, `bun dev:web` and `bun dev:backend` start one part each.

7. To open the admin panel at `/admin`, sign in once, then make yourself a super admin. Manufacturer research and norm imports also need a Claude API key on the deployment:

   ```bash
   cd packages/backend
   bunx convex run admin:grantSuperAdmin '{"email":"you@example.com"}'
   bunx convex env set ANTHROPIC_API_KEY <key>
   ```

   `AI_MODEL` switches to another Claude model. The panel never sends email; see `docs/adr/0006`.

## Checks

CI runs these on every pull request into `main`; run them before you push:

```bash
bun run lint
bun run format:check
bun run typecheck
bun run test
bun run build
cd apps/app && bun run e2e
```

### End-to-end tests

`bun run e2e` in `apps/app` runs the Playwright tests of `apps/app/e2e` against the built app: it starts a local Convex backend of its own (Convex's anonymous mode, no account needed), builds the website and the app against it, serves them with `wrangler dev` and the app's Worker, runs the tests and stops everything (`docs/adr/0066`). Arguments go to Playwright: `bun run e2e invoices`, `bun run e2e --ui`. The first run needs Playwright's browser: `bunx playwright install chromium --only-shell` in `apps/app` (or `E2E_CHROMIUM=/path/to/chrome`).

- `bun e2e/run.ts --serve` keeps the backend and the app running and prints their addresses; with those exported, `bunx playwright test <file>` reruns a test at once, without building.
- `E2E_THROTTLE=1` replays the timings of `e2e/performance.e2e.ts` on a slow phone; `E2E_TRACE=on` records traces; `E2E_VERBOSE=1` shows the servers' output. The report is in `apps/app/e2e/.output/report`.
- A test signs in without email: it makes the person, the firm and the session through the backend (`e2e/support/backend.ts`), and the `test` of `e2e/support/test.ts` gives each test its own (`test.use({ account: "none" | "new" | "firm" })`).

CI is [heavy](https://github.com/pnkfluffy/heavy), on Marius's Mac (`docs/adr/0053`). It runs the checks of `.ci/factory.json` on each open pull request and posts the `ci-cd/gate` status. The checks share one Turbo cache on the Mac and run only for the parts a change touches (`docs/adr/0067`). To make a Mac the CI machine, turn on Remote Login (System Settings → General → Sharing), then run `sh .ci/setup-mac.sh` from an up-to-date checkout of `main`. Run it again after `package.json` moves to another Bun, with heavy's other machines switched on: it puts that Bun on them too.

## Deployment

The website and the app are static files on Cloudflare plus a small Worker, `devize-app`, at one address (`apps/app/wrangler.jsonc`, `docs/adr/0056`, `docs/adr/0057`): at `/` the Worker shows the app to someone signed in in that browser and the website to everyone else, and the website stays at `/home`. Workers Builds builds and deploys it from GitHub: in the Worker's Settings → Build, connect the repository with `apps/app` as the root directory, `cd ../.. && bun install --frozen-lockfile && cd packages/backend && npx convex deploy --cmd 'cd ../.. && bun run build --filter=@devize/app' --cmd-url-env-var-name VITE_CONVEX_URL` as the build command (it builds the website, then the app, and puts them together), `npx wrangler@4.172.1 deploy` as the deploy command and `npx wrangler@4.172.1 preview` as the Preview command. Its build variables, set for production and for previews separately:

- `SKIP_DEPENDENCY_INSTALL`: `true`. Cloudflare's own install would run in `apps/app`, away from `bun.lock` at the root; the build command installs from the root instead.
- `CONVEX_DEPLOY_KEY`: production's deploy key for production, a preview deploy key for previews, never production's there. `convex deploy` pushes the Convex functions first, then builds the app against the deployment's address.
- `VITE_TURNSTILE_SITE_KEY`: the Turnstile widget's site key, so sign-in codes go out (below).
- `VITE_SITE_URL`: the Worker's own address, for the website's canonical links, sitemap and shared-link picture. A build without it, or with a `localhost` or `workers.dev` address, asks search engines to keep out, so the site can be checked before it has its domain.
- `VITE_SENTRY_DSN`: where error reports go; without it, none are sent.

Set `SITE_URL`, the Convex Auth keys, `AUTH_RESEND_KEY` (and `AUTH_EMAIL_FROM`), `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` and `ANTHROPIC_API_KEY` on the production Convex deployment. In `packages/backend`, `bunx @convex-dev/auth --prod --web-server-url <app URL>` sets `SITE_URL` and the keys, and `bunx convex env set --prod AUTH_RESEND_KEY` the Resend key.

With a preview deploy key, each branch gets its own Convex backend, with its own address. Google needs one fixed address to send people back to, so previews offer only the emailed code and the sign-in page hides Google there.

A new preview backend starts with the project's default variables for previews. Give them their own Convex Auth keys, never production's: a preview runs whatever a branch pushes, and with production's key it could sign production sessions. Convex Auth also needs a `SITE_URL`, which can be the production address, since codes don't redirect anywhere:

```bash
cd packages/backend
bun run auth:keys > preview.env
echo "SITE_URL=https://<production app URL>" >> preview.env
bunx convex env default set --type preview --from-file preview.env
bunx convex env default set --type preview AUTH_RESEND_KEY
rm preview.env
```

Defaults only reach preview backends created afterwards. For one that already exists, set the same variables on it in the Convex dashboard.

Sign-in codes go out only with a token from an invisible Cloudflare Turnstile widget, which Convex checks (`docs/adr/0055`): create one in Cloudflare's dashboard (Turnstile → Add widget, mode Invisible) for the app's workers.dev address and its previews, give the app its site key as `VITE_TURNSTILE_SITE_KEY`, then store its secret key on production with `bunx convex env set --prod TURNSTILE_SECRET_KEY` and on new previews with `bunx convex env default set --type preview TURNSTILE_SECRET_KEY` (both ask for the key).

`SITE_URL` on production is the app's address, where Google sign-in sends people back. To have it send them back to a second address too, such as the workers.dev one while the app moves to a domain of its own, list that origin: `bunx convex env set --prod AUTH_REDIRECT_ORIGINS https://devize-app.<account>.workers.dev`, several separated by commas.

The app first ran on Vercel, in the projects `devize` and `devize-web` of the team `orvibo`. They are paused since 10 December 2026 (`docs/adr/0061`), and nothing in this repository deploys to them.

### Website

The website (`apps/web`) is built with the app and served by `devize-app` (above). It was first its own Worker, `devize-web` (`docs/adr/0054`), which is being switched off (no address, no builds) but not deleted (`docs/adr/0061`). On its own, `bun run build` in `apps/web` reads `VITE_APP_URL`, the app's address for the sign-in buttons, when the app is elsewhere; without it, those links stay on the site's own address.

`RENDERER=react-dom bun run build` builds it with React DOM instead of TanStack Redact, and `bun run build` fails when a page passes its byte budget.
