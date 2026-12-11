import { hasSessionHint } from "../src/lib/session-hint";
import { appShellPath } from "./app-shell";
import { securityHeaders } from "./headers";
import { offerTexts } from "./offer-texts";

/**
 * The Worker that serves the website and the app at one address (ADR 0056,
 * ADR 0057). Cloudflare serves every file itself: the website's pages, the
 * app's scripts. This runs for "/" (run_worker_first), where it picks the
 * website or the app, and for every request that matches no file: an app
 * page's address, a missing file, a link preview's request for an Ofertă,
 * and the Ofertă page asking which address its client signs from.
 */

type Env = { ASSETS: { fetch: (request: Request) => Promise<Response> } };

// A link preview waits for the page; Convex gets this long to name the firm.
const CONVEX_TIMEOUT_MS = 1500;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/") {
      return home(request, env, url);
    }
    if (url.pathname === "/api/client-address") {
      return clientAddress(request);
    }
    const offer = /^\/o\/([^/]+)\/?$/.exec(url.pathname);
    if (offer?.[1] && (request.method === "GET" || request.method === "HEAD")) {
      // A browser gets the app at once; a link preview, the firm's name.
      return isNavigation(request)
        ? appShell(request, env)
        : offerPage(request, env, decodeURIComponent(offer[1]));
    }
    if (url.pathname.startsWith("/assets/") || !isPage(request)) {
      return missingFile();
    }
    return appShell(request, env);
  },
};

/**
 * "/" is the app for someone signed in in this browser and the website for
 * everyone else, search engines included. The browser says which with a
 * cookie the app keeps (src/lib/session-hint.ts). Coming back from Google,
 * the address carries the code the app signs in with, before any cookie.
 */
async function home(request: Request, env: Env, url: URL): Promise<Response> {
  const app =
    url.searchParams.has("code") ||
    hasSessionHint(request.headers.get("Cookie"));
  const response = app
    ? await appShell(request, env)
    : withHeaders(await env.ASSETS.fetch(request), siteHeaders);
  // The same address answers two pages: no cache may keep one for the other.
  response.headers.set("Cache-Control", "no-cache");
  response.headers.append("Vary", "Cookie");
  return response;
}

// Pages whose address holds their only key: an Ofertă, and the page that
// presents Devize to a Producător (ADR 0058).
const tokenPages = ["/o/", "/prezentare/"];

/**
 * The app, for any of its pages: the router in the browser shows the page.
 * A page whose address is its key keeps the token out of every Referer.
 */
async function appShell(request: Request, env: Env): Promise<Response> {
  const shell = await env.ASSETS.fetch(
    new Request(new URL(appShellPath, request.url)),
  );
  const response = withHeaders(shell);
  const { pathname } = new URL(request.url);
  if (tokenPages.some((prefix) => pathname.startsWith(prefix))) {
    response.headers.set("Referrer-Policy", "no-referrer");
  }
  return response;
}

/** A browser opening an address, as opposed to a script or a preview bot. */
function isNavigation(request: Request): boolean {
  return request.headers.get("Sec-Fetch-Mode") === "navigate";
}

/** A request for a page: a browser's, or curl's that asks for HTML. */
function isPage(request: Request): boolean {
  return (
    (request.method === "GET" || request.method === "HEAD") &&
    (isNavigation(request) ||
      (request.headers.get("Accept")?.includes("text/html") ?? false))
  );
}

/**
 * The address a request comes from, which the Ofertă page keeps with a
 * client's signature as evidence (ADR 0038). Only Cloudflare knows it.
 */
function clientAddress(request: Request): Response {
  const address = request.headers.get("CF-Connecting-IP") ?? undefined;
  return withHeaders(
    Response.json({ address }, { headers: { "Cache-Control": "no-store" } }),
  );
}

/**
 * A file that isn't there, most often a script an older version of the app
 * asked for. Answering index.html would put a page in the browser's cache
 * under a script's name, for a year (_headers makes /assets/* immutable); a
 * 404 that isn't kept lets the app load its newer version instead
 * (router.tsx).
 */
function missingFile(): Response {
  return withHeaders(
    new Response("Not found", {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
      },
    }),
  );
}

/**
 * The app's page for a link preview (a chat's, an email's), which names the
 * firm the Ofertă is from. A browser opening the link gets the app at once
 * (appShell), without waiting for Convex. Never cached,
 * and never tells another site its address: the token is the Ofertă's only
 * key.
 */
async function offerPage(
  request: Request,
  env: Env,
  token: string,
): Promise<Response> {
  const page = await env.ASSETS.fetch(
    new Request(new URL(appShellPath, request.url)),
  );
  const html = await page.text();
  const offer = await readOffer(convexUrlOf(html), token);
  const title = offer
    ? offerTexts.titleFrom.replace("{firm}", offer.firm)
    : offerTexts.title;
  const description = offer?.title || offerTexts.description;

  const response = new HTMLRewriter()
    .on("title", {
      element(element) {
        element.setInnerContent(title);
      },
    })
    .on('meta[name="description"]', {
      element(element) {
        element.setAttribute("content", description);
      },
    })
    .on("head", {
      element(element) {
        element.append(
          [
            meta("property", "og:title", title),
            meta("property", "og:description", description),
            meta("name", "referrer", "no-referrer"),
          ].join(""),
          { html: true },
        );
      },
    })
    .transform(
      new Response(html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
    );
  const answer = withHeaders(response);
  answer.headers.set("Cache-Control", "no-store");
  answer.headers.set("Referrer-Policy", "no-referrer");
  return answer;
}

/** The Convex deployment the app was built for, which index.html names. */
function convexUrlOf(html: string): string | undefined {
  const value = /<meta name="devize:convex-url" content="([^"]+)"/.exec(
    html,
  )?.[1];
  return value && /^https?:\/\/[^/]+$/.test(value) ? value : undefined;
}

/** The Ofertă's firm and title, or null if Convex doesn't answer in time. */
async function readOffer(
  convexUrl: string | undefined,
  token: string,
): Promise<{ firm: string; title: string } | null> {
  if (!convexUrl) return null;
  try {
    const response = await fetch(`${convexUrl}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: "offers/public:view",
        args: { token },
        format: "json",
      }),
      signal: AbortSignal.timeout(CONVEX_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const answer = (await response.json()) as {
      status?: string;
      value?: { firm?: { name?: unknown }; title?: unknown } | null;
    };
    const firm = answer.value?.firm?.name;
    if (answer.status !== "success" || typeof firm !== "string") return null;
    const title = answer.value?.title;
    return { firm, title: typeof title === "string" ? title : "" };
  } catch {
    return null;
  }
}

function meta(key: "name" | "property", name: string, content: string) {
  return `<meta ${key}="${name}" content="${escapeAttribute(content)}">`;
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * The website's pages say themselves whether search engines may index them
 * (a robots tag, off the site's own domain), so they get the security
 * headers without the app's noindex.
 */
const siteHeaders = securityHeaders.filter(([name]) => name !== "X-Robots-Tag");

/** A response with the security headers, which _headers can't add. */
function withHeaders(
  response: Response,
  headers: ReadonlyArray<readonly [string, string]> = securityHeaders,
): Response {
  const copy = new Response(response.body, response);
  for (const [name, value] of headers) {
    copy.headers.set(name, value);
  }
  return copy;
}
