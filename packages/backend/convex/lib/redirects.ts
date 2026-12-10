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

/**
 * The origin of an address of the app, if the app is served there: SITE_URL
 * or an origin in AUTH_REDIRECT_ORIGINS. Null for anything else, so nobody
 * can have a code meant for Devize sent to a site of theirs.
 */
export function appOrigin(address: string): string | null {
  let origin: string;
  try {
    origin = new URL(address).origin;
  } catch {
    return null;
  }
  const site = env.SITE_URL?.trim().replace(/\/+$/, "");
  const allowed = [
    ...(site ? [safeOrigin(site)] : []),
    ...extraOrigins(),
  ].filter((entry): entry is string => entry !== null);
  return allowed.includes(origin) ? origin : null;
}

function safeOrigin(address: string): string | null {
  try {
    return new URL(address).origin;
  } catch {
    return null;
  }
}
