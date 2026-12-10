/**
 * The app's pages the site links to. The site and the app share one address
 * (ADR 0057), so the build, which follows the site's links, must leave these
 * to the app (vite.config.ts). No imports: vite.config.ts reads this too.
 */
export const appPaths = {
  /** The sign-in page, which sends someone signed in on to the app. */
  signIn: "/login",
  /** The producers' list, where a Producător claims its profile. */
  producers: "/producers",
  /** The legal documents, which ship with the app. */
  terms: "/termeni",
  dpa: "/acord-prelucrare-date",
  privacy: "/confidentialitate",
} as const;
