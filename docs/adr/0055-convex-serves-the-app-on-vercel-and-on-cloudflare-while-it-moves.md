# Convex serves the app on Vercel and on Cloudflare while it moves

Superseded in part by ADR 0061 (10 December 2026): the copy on Vercel is paused, BotID is gone and `TURNSTILE_CHECK=off` replaces `BOTID_CHECK=off`. The Turnstile check below stays.

The app moves from Vercel to Cloudflare Workers (ADR 0054 did the site). For a while both copies of the app run against the same Convex deployments, and the one on Vercel stays the production app until the one on Cloudflare has been checked. Two things in Convex only know the app on Vercel:

- A sign-in code goes out only with the OIDC token Vercel gives the app's functions after a BotID check (ADR 0052). The app on Cloudflare has no functions on Vercel, so it can't get one.
- Convex Auth sends people back from Google only to `SITE_URL`, which stays the Vercel address until the move is checked.

## Codes from the app on Cloudflare need a Turnstile token

Marius chose (10 December 2026) invisible Cloudflare Turnstile to replace BotID. The sign-in page on Cloudflare runs Turnstile's invisible widget with the action `sign-in` and sends its token with the request: `signIn("email-code", { email, turnstileToken })`. Convex sends the token and `TURNSTILE_SECRET_KEY` to Cloudflare's siteverify, and a code goes out only when Cloudflare answers `success: true` for the action `sign-in`. Each token works once, for five minutes.

- A request with a Turnstile token is judged by Turnstile alone; a request without one by BotID, as before. Neither can stand in for the other.
- Without `TURNSTILE_SECRET_KEY` no Turnstile token passes, so sending one where Turnstile isn't set up gets no code.
- A token longer than Cloudflare's 2048 characters, or that isn't text, is refused without asking Cloudflare.
- If Cloudflare can't be reached or answers with an error, no code goes out and the page asks to try again. Google sign-in still works.
- `BOTID_CHECK=off` turns both checks off, for a development deployment.
- Which addresses may show the widget is set on the widget in Cloudflare's dashboard. Convex doesn't check the hostname Cloudflare reports, so a preview on its own workers.dev address works once its address is allowed there.

The rest of ADR 0031 and ADR 0052 stands: `email-code` asks `email-code-sender`, which clients can't call, to send and check codes, and a refused request stores nothing and counts nothing against the address.

## Google may send people back to origins listed in `AUTH_REDIRECT_ORIGINS`

`callbacks.redirect` in `convex/auth.ts` keeps Convex Auth's own rule: a path or query goes to `SITE_URL`, and a full address must be on `SITE_URL`. It also accepts a full address on an origin listed in `AUTH_REDIRECT_ORIGINS`, separated by commas, such as `https://devize-app.<account>.workers.dev`. The app on Cloudflare passes its own address as `redirectTo`, and the code Google's sign-in ends with goes back there.

- The address must be the origin itself or continue with `/` or `?`, so `https://devize-app.example.workers.dev.attacker.example` and `…@attacker.example` are refused.
- An entry that isn't a bare origin (with a path, `*`, empty) is ignored rather than read as allowing more.
- Emails (invitations, offers, producers' links) still link to `SITE_URL`, so they open the app on Vercel until `SITE_URL` changes.

## Consequences

- To turn this on, Marius creates an invisible Turnstile widget for the app's workers.dev address and stores its secret on the Convex deployments as `TURNSTILE_SECRET_KEY`. The site key goes to the app's build on Cloudflare with the app's move. `AUTH_REDIRECT_ORIGINS` on production is set to the app's workers.dev origin. Until then nothing changes for the app on Vercel.
- Cloudflare receives the visitor's IP address and a few technical details of the browser when the widget runs. The privacy page names it when the app on Cloudflare goes live, with the move of the app.
- Once the app on Cloudflare is the production app, `SITE_URL` becomes its address, and BotID's check, its token and `AUTH_REDIRECT_ORIGINS` are removed. That change replaces ADR 0052.
