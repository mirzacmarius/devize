import { legalPaths } from "./legal";

const publicPages = new Set<string>(["/login", ...Object.values(legalPaths)]);

/**
 * The pages anyone can open without signing in: the sign-in page, the legal
 * documents (which emails to producers, the website and the sign-in page link
 * to), an Ofertă's link, which the firm's client opens without an account,
 * and the page presenting Devize to a Producător, which the answer to its
 * reply links to. Every other page sends people to sign in first.
 */
export function isPublicPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return publicPages.has(path) || /^\/(o|prezentare)\/[^/]+$/.test(path);
}
