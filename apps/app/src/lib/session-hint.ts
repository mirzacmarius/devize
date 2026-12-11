/**
 * A cookie that says only that this browser has a session, so the Worker
 * opens the app at "/" and everyone else gets the website there (ADR 0057).
 * The session itself stays in localStorage, where Convex Auth keeps it: the
 * cookie carries no token and lets nobody in. A stale one shows the app,
 * whose guard sends to the sign-in page, which clears it.
 *
 * The website reads the same name (apps/web/src/lib/session-hint.ts).
 */
export const sessionHintCookie = "devize-sesiune";

/** As long as Convex Auth keeps a session without use. */
const maxAgeSeconds = 30 * 24 * 60 * 60;

/** Whether a Cookie header, or document.cookie, holds the hint. */
export function hasSessionHint(cookies: string | null): boolean {
  return (cookies ?? "")
    .split(";")
    .some((pair) => pair.trim().startsWith(`${sessionHintCookie}=1`));
}

/** Keeps the hint in step with Convex Auth, from AuthBridge (main.tsx). */
export function setSessionHint(signedIn: boolean) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  const value = signedIn ? `1; Max-Age=${maxAgeSeconds}` : "; Max-Age=0";
  // eslint-disable-next-line unicorn/no-document-cookie -- one flag, no library needed
  document.cookie = `${sessionHintCookie}=${value}; Path=/; SameSite=Lax${secure}`;
}
