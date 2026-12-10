/**
 * The app's cookie that says this browser has a session, for which the
 * Worker opens the app at "/" (apps/app/src/lib/session-hint.ts, ADR 0057).
 * A copy of the app's name; session-hint.test.ts keeps the two the same.
 */
export const sessionHintCookie = "devize-session";

export function hasSessionHint(cookies: string): boolean {
  return cookies
    .split(";")
    .some((pair) => pair.trim().startsWith(`${sessionHintCookie}=1`));
}
