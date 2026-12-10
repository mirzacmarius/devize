import {
  createRootRouteWithContext,
  type ErrorComponentProps,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { AppError } from "@/components/app-error";
import { NotFound } from "@/components/not-found";
import { isSignedIn } from "@/lib/auth-state";
import { isPublicPath } from "@/lib/public-paths";
import { signInPath } from "@/lib/return-path";
import type { RouterContext } from "@/router";

/**
 * Every page but the public ones (lib/public-paths.ts) is for people signed
 * in: anyone else goes to the sign-in page, which brings them back here.
 */
export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async ({ location }) => {
    if (isPublicPath(location.pathname)) {
      return;
    }
    if (!(await isSignedIn())) {
      throw redirect({ href: signInPath(location.href), replace: true });
    }
  },
  component: Outlet,
  notFoundComponent: NotFound,
  errorComponent: RootError,
});

function RootError({ error, reset }: ErrorComponentProps) {
  return <AppError error={error} reset={reset} />;
}
