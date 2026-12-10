import { env } from "../_generated/server";

/**
 * The address Google's sign-in sends someone back to, with its code, for the
 * `redirectTo` the app passed. As in Convex Auth's own check, a path or query
 * goes to SITE_URL, and a full address must be on SITE_URL. It may also be
 * on an origin listed in AUTH_REDIRECT_ORIGINS, separated by commas, such as
 * the workers.dev address while the app moves to a domain of its own, or a
 * laptop's. Anything else throws, so nobody can have a sign-in code sent to
 * a site of theirs.
 */
export function signInRedirect(redirectTo: string): string {
  const site = env.SITE_URL?.trim().replace(/\/+$/, "");
  if (!site) {
    throw new Error("SITE_URL is not set, so Google can't send anyone back.");
  }
  if (redirectTo.startsWith("/") || redirectTo.startsWith("?")) {
    return `${site}${redirectTo}`;
  }
  const allowed = [site, ...extraOrigins()];
  if (allowed.some((origin) => isOn(redirectTo, origin))) {
    return redirectTo;
  }
  throw new Error(
    `Invalid \`redirectTo\` ${redirectTo}: it isn't on SITE_URL or an origin in AUTH_REDIRECT_ORIGINS.`,
  );
}

/** The origins in AUTH_REDIRECT_ORIGINS; an entry that isn't one is left out. */
function extraOrigins(): string[] {
  return (env.AUTH_REDIRECT_ORIGINS ?? "")
    .split(",")
    .map((entry) => entry.trim().replace(/\/+$/, ""))
    .filter((entry) => {
      try {
        return new URL(entry).origin === entry;
      } catch {
        return false;
      }
    });
}

/**
 * Whether `address` is `base` itself or under it. What follows `base` must
 * end it, or start its path or query: "https://a.dev@b.example" and
 * "https://a.dev.b.example" are other sites.
 */
function isOn(address: string, base: string): boolean {
  if (!address.startsWith(base)) {
    return false;
  }
  const next = address[base.length];
  return next === undefined || next === "/" || next === "?";
}
