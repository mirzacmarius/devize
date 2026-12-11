import { afterEach, describe, expect, mock, test } from "bun:test";
import worker from "./index";

const CONVEX = "https://happy-animal-123.convex.cloud";
const page = `<!doctype html><html lang="ro"><head><title>Devize</title><meta name="description" content="Devize"><meta name="devize:convex-url" content="${CONVEX}"></head><body><div id="root"></div></body></html>`;

const site = `<!doctype html><html lang="ro"><head><title>Devize: devize de construcții</title></head><body><main>Site</main></body></html>`;

// Cloudflare's files: the app at /app-shell (scripts/with-site.ts), the
// website's home page at /.
const assets = {
  fetch: mock(async (request: Request) => {
    const { pathname } = new URL(request.url);
    const body =
      pathname === "/app-shell" ? page : pathname === "/" ? site : null;
    return body
      ? new Response(body, { headers: { "Content-Type": "text/html" } })
      : new Response("Not found", { status: 404 });
  }),
};
const env = { ASSETS: assets };
const realFetch = globalThis.fetch;

function convexAnswers(answer: (body: { args: { token: string } }) => unknown) {
  globalThis.fetch = mock(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(`${CONVEX}/api/query`);
      return Response.json(answer(JSON.parse(String(init?.body))));
    },
  ) as unknown as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

const open = (path: string, headers: Record<string, string> = {}) =>
  worker.fetch(
    new Request(`https://devize-app.example.workers.dev${path}`, { headers }),
    env,
  );

describe("the address /", () => {
  const navigate = { "Sec-Fetch-Mode": "navigate", Accept: "text/html" };

  test("shows the website to someone not signed in, as search engines see it", async () => {
    const response = await open("/", navigate);
    expect(await response.text()).toContain("<main>Site</main>");
    // The website's pages carry their own robots tag; the app's noindex
    // would keep the home page out of search on the site's own domain.
    expect(response.headers.get("X-Robots-Tag")).toBeNull();
    expect(response.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
  });

  test("opens the app for someone signed in in this browser", async () => {
    const response = await open("/", {
      ...navigate,
      Cookie: "theme=dark; devize-session=1",
    });
    expect(await response.text()).toContain('<div id="root">');
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });

  // Google sends people back to "/?code=…" before the app has set its
  // cookie: the website there would never sign them in.
  test("opens the app for the code Google sends back", async () => {
    const response = await open("/?code=12345678", navigate);
    expect(await response.text()).toContain('<div id="root">');
  });

  test("is never kept by a cache for the other kind of visitor", async () => {
    for (const headers of [
      navigate,
      { ...navigate, Cookie: "devize-session=1" },
    ]) {
      const response = await open("/", headers);
      expect(response.headers.get("Cache-Control")).toBe("no-cache");
      expect(response.headers.get("Vary")).toContain("Cookie");
    }
  });
});

describe("a Producător's presentation", () => {
  test("opens the app and keeps its token out of a Referer", async () => {
    const response = await open("/prezentare/abc123", {
      "Sec-Fetch-Mode": "navigate",
      Accept: "text/html",
    });
    expect(await response.text()).toContain('<div id="root">');
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  });
});

describe("an Ofertă's link", () => {
  test("opens the app at once in a browser, without asking Convex", async () => {
    globalThis.fetch = mock(async () => {
      throw new Error("Convex must not be asked for a browser's page");
    }) as unknown as typeof fetch;
    const response = await open("/o/tok123", {
      "Sec-Fetch-Mode": "navigate",
      Accept: "text/html",
    });
    expect(await response.text()).toContain('<div id="root">');
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  test("names the firm for a chat's preview", async () => {
    convexAnswers(({ args }) => ({
      status: "success",
      value:
        args.token === "tok123"
          ? { firm: { name: 'Zidaru & Fiii "SRL"' }, title: "Mansardă <etaj>" }
          : null,
    }));
    const response = await open("/o/tok123");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(
      '<title>Ofertă de la Zidaru &amp; Fiii "SRL"</title>',
    );
    expect(html).toContain(
      '<meta property="og:title" content="Ofertă de la Zidaru &amp; Fiii &quot;SRL&quot;">',
    );
    expect(html).toContain('content="Mansardă &lt;etaj&gt;"');
    // The token must not leave in a Referer, nor the page stay in a cache.
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
  });

  test("still opens with a plain title when Convex fails or knows no such link", async () => {
    globalThis.fetch = mock(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    const offline = await (await open("/o/tok123")).text();
    expect(offline).toContain("<title>Ofertă</title>");

    convexAnswers(() => ({ status: "success", value: null }));
    const missing = await open("/o/unknown");
    expect(missing.status).toBe(200);
    expect(await missing.text()).toContain("<title>Ofertă</title>");
  });
});

test("tells the Ofertă page the address its client signs from, uncached", async () => {
  const response = await open("/api/client-address", {
    "CF-Connecting-IP": "203.0.113.7",
  });
  expect(await response.json()).toEqual({ address: "203.0.113.7" });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});

describe("an address that matches no file", () => {
  // Otherwise a browser keeps index.html for a year under a script's name.
  test("answers a script's request with a 404 that no cache keeps", async () => {
    for (const path of ["/assets/index-old123.js", "/favicon.ico"]) {
      const response = await open(path, { Accept: "*/*" });
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
    // Even one that asks for HTML, under /assets.
    const html = await open("/assets/x.js", { Accept: "text/html" });
    expect(html.status).toBe(404);
  });

  test("gives a page's request the app, with the security headers", async () => {
    const response = await open("/estimates/abc", { Accept: "text/html" });
    expect(await response.text()).toContain('<div id="root">');
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
  });
});

// workerd refuses to start a Worker whose main module exports anything but
// its handlers ("Incorrect type for map entry").
test("exports only the Worker's handler", async () => {
  expect(Object.keys(await import("./index"))).toEqual(["default"]);
});
