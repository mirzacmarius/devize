import { securityHeaders } from "./headers";
import { offerTexts } from "./offer-texts";

/**
 * The app's Worker (ADR 0056). Cloudflare serves the app's files itself, and
 * index.html when a browser opens any page's address (a request with
 * Sec-Fetch-Mode: navigate), so this runs only for other requests that match
 * no file: a missing file, a link preview's request for an Ofertă, and the
 * Ofertă page asking which address its client signs from.
 */

type Env = { ASSETS: { fetch: (request: Request) => Promise<Response> } };

// A link preview waits for the page; Convex gets this long to name the firm.
const CONVEX_TIMEOUT_MS = 1500;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/client-address") {
      return clientAddress(request);
    }
    const offer = /^\/o\/([^/]+)\/?$/.exec(url.pathname);
    if (offer?.[1] && (request.method === "GET" || request.method === "HEAD")) {
      return offerPage(request, env, decodeURIComponent(offer[1]));
    }
    // A page asked for by something that isn't a browser's navigation, such
    // as curl, still gets the app.
    if (
      !url.pathname.startsWith("/assets/") &&
      request.headers.get("Accept")?.includes("text/html")
    ) {
      return withHeaders(await env.ASSETS.fetch(request));
    }
    return missingFile();
  },
};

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
 * firm the Ofertă is from. A browser opening the link gets index.html from
 * Cloudflare directly, with the same headers from _headers. Never cached,
 * and never tells another site its address: the token is the Ofertă's only
 * key.
 */
async function offerPage(
  request: Request,
  env: Env,
  token: string,
): Promise<Response> {
  const page = await env.ASSETS.fetch(new Request(new URL("/", request.url)));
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

/** A response with the app's security headers, which _headers can't add. */
function withHeaders(response: Response): Response {
  const copy = new Response(response.body, response);
  for (const [name, value] of securityHeaders) {
    copy.headers.set(name, value);
  }
  return copy;
}
