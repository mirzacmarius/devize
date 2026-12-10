import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { notFoundPageHeader } from "./lib/not-found-page";

// Runs only in `vite dev` and while the build writes the pages: the site
// itself is static files.
//
// 404.html must hold the tree the browser renders at an unknown address (the
// root route's not-found page). A page from its own route would differ, and
// React DOM would then rebuild the page with a hydration error. So the build
// asks for an address no route has, and this answers it with 200, because the
// build keeps only pages that answer 200.
export default createServerEntry({
  async fetch(request, options) {
    const response = await handler.fetch(request, options);
    if (response.status !== 404 || !request.headers.has(notFoundPageHeader)) {
      return response;
    }
    return new Response(response.body, {
      status: 200,
      headers: response.headers,
    });
  },
});
