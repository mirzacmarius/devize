/**
 * The Cloudflare Turnstile action the backend accepts tokens for
 * (emailSignIn.ts, ADR 0055). A copy, so the page doesn't load the backend's
 * sign-in code; sign-in.test.ts keeps the two equal.
 */
export const TURNSTILE_ACTION = "sign-in";
