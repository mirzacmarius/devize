/**
 * The site's settings, written in at build time from VITE_ variables
 * (vite.config.ts checks that they are addresses). Every VITE_ value ends up
 * in the pages and the browser code, so nothing secret goes here.
 */
const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, "");

export const env = {
  /**
   * The product app, where "Intră în aplicație" leads. Empty when the app is
   * at the site's own address, served by the same Worker (ADR 0057); the dev
   * server runs the two apart.
   */
  VITE_APP_URL: import.meta.env.VITE_APP_URL
    ? withoutTrailingSlash(import.meta.env.VITE_APP_URL)
    : import.meta.env.DEV
      ? "http://localhost:3000"
      : "",
  /** This site's own address, for canonical links and the sitemap. */
  VITE_SITE_URL: import.meta.env.VITE_SITE_URL
    ? withoutTrailingSlash(import.meta.env.VITE_SITE_URL)
    : undefined,
};
