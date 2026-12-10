import { env } from "@/env";
import { isIndexable } from "./indexing";

/**
 * The site's own address, for canonical links, the sitemap and structured
 * data. VITE_SITE_URL sets it; a local build falls back to the dev server.
 */
export const siteUrl = env.VITE_SITE_URL ?? "http://localhost:3001";

/** Whether search engines may index this build (lib/indexing.ts). */
export const indexable = isIndexable(env.VITE_SITE_URL);

/** An absolute address on the site, for canonical links and structured data. */
export const absolute = (path: string) => new URL(path, siteUrl).toString();
