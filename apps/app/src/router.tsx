import { type AnyRouter, createRouter } from "@tanstack/react-router";
import type { ConvexReactClient } from "convex/react";
import { searchFormat } from "./lib/navigation";
import { routeTree } from "./routeTree.gen";

export type RouterContext = { convex: ConvexReactClient };

/**
 * The app's pages. A page's code and its first Convex queries start loading
 * while the pointer rests on its link or a finger presses it (ADR 0056); a
 * Convex query stays subscribed, so the page shows live data as it opens.
 */
export function createAppRouter(convex: ConvexReactClient) {
  const router = createRouter({
    routeTree,
    context: { convex },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadDelay: 50,
    // Convex keeps its own data fresh; loaders only start subscriptions.
    defaultPreloadStaleTime: 0,
    // Another Deviz (or norm, or invoice) is another page: its state starts
    // afresh.
    defaultRemountDeps: ({ params }) => params,
    parseSearch: searchFormat.parse,
    stringifySearch: searchFormat.stringify,
  });
  reloadWhenStale(router);
  return router;
}

/**
 * After a deploy, the files an open tab was built with are gone. When one
 * fails to load, the tab loads its next page in full, from the new version,
 * instead of failing on a hover or showing an error.
 */
function reloadWhenStale(router: AnyRouter) {
  let stale = false;
  window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault();
    stale = true;
  });
  router.subscribe("onBeforeNavigate", ({ toLocation, pathChanged }) => {
    if (stale && pathChanged) {
      window.location.assign(toLocation.href);
    }
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
