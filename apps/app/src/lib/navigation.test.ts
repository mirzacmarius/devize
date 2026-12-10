import { expect, test } from "bun:test";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { isSignedIn, setAuthState } from "./auth-state";
import { replaceAddress, searchFormat } from "./navigation";

// Coming back from Google, Convex Auth takes the code out of the address,
// then signs in with it. The page's guard waits for that sign-in.
test("the address changes while the page still waits for the sign-in", async () => {
  setAuthState({ isLoading: true, isAuthenticated: false });
  let opened = false;
  const root = createRootRoute();
  const estimates = createRoute({
    getParentRoute: () => root,
    path: "/estimates",
    beforeLoad: async () => {
      opened = await isSignedIn();
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([estimates]),
    history: createMemoryHistory({
      initialEntries: ["/estimates?code=12345678&view=own"],
    }),
    parseSearch: searchFormat.parse,
    stringifySearch: searchFormat.stringify,
    // Without a window the router takes itself for a server's, which never
    // changes the address.
    isServer: false,
    origin: "https://devize.invalid",
  });

  // As Convex Auth calls it: what it returns is awaited before signing in.
  const replaced = await Promise.race([
    Promise.resolve(replaceAddress(router, "/estimates?view=own")).then(
      () => true,
    ),
    Bun.sleep(1000).then(() => false),
  ]);
  expect(replaced).toBe(true);
  expect(router.history.location.href).toBe("/estimates?view=own");
  expect(opened).toBe(false);

  setAuthState({ isLoading: false, isAuthenticated: true });
  await router.load();
  expect(opened).toBe(true);
});
