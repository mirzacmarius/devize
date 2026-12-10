# The copy on Vercel is paused and BotID is gone

Supersedes ADR 0052 (sign-in codes after a Vercel BotID check) and the part of ADR 0055 where Convex serves the app on Vercel and on Cloudflare. Turnstile stays as ADR 0055 describes it.

Once Google sign-in and the emailed code had been checked on Cloudflare, Marius chose on 10 December 2026 to retire the copy on Vercel: pause it, delete nothing.

## What changed

- **Vercel.** The projects `devize` and `devize-web` of the team `orvibo` are paused, so their addresses answer 503 and a push builds nothing there; their Ignored Build Step is also `exit 0`. Unpausing brings back their last deployment, the old Next.js app, whose sign-in page can no longer send codes (below).
- **Convex.** `SITE_URL` on production is the Cloudflare address, so Google sends people back there with no extra setting. `AUTH_REDIRECT_ORIGINS` stays, for a second address: the workers.dev one once the app has a domain, or a laptop's.
- **Sign-in codes.** Convex no longer takes the OIDC token Vercel gave the app's `/api/sign-in-code`: a request without a Turnstile token gets no code, and `jose` left the backend. `TURNSTILE_CHECK=off` turns the check off on a development deployment, in place of `BOTID_CHECK=off`, which nothing reads now.
- **Build.** The app reads only `VITE_CONVEX_URL`; the `NEXT_PUBLIC_CONVEX_URL` fallback for the old CI is gone.
- **Legal texts.** The privacy policy and Annex 3 of the data processing agreement no longer name Vercel. The agreement said Vercel hosted the app "until it has fully moved to Cloudflare", so its version (`TERMS_VERSION`) stays and firms aren't asked to accept it again.
- **The `devize-web` Worker** on Cloudflare, the site's own address before ADR 0057, is no longer needed. Marius chose to switch off its workers.dev address, its preview addresses and its builds, in Cloudflare's dashboard, and not to delete it. `apps/web/wrangler.jsonc` stays, so it can be deployed again by hand.

## Consequences

- Turning Vercel back on would take reverting this change, not only unpausing.
- A development deployment that had `BOTID_CHECK=off` needs `bunx convex env set TURNSTILE_CHECK off`, or its sign-in page asks for a Turnstile token it doesn't have.
- Vercel still reports on each commit, as failed with "Deployment was blocked", until its GitHub connection is removed in the projects' settings. `ci-cd/gate` is the check that counts.
