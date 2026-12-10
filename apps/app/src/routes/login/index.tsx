import { createFileRoute, redirect } from "@tanstack/react-router";
import { isSignedIn } from "@/lib/auth-state";
import { returnPath } from "@/lib/return-path";
import Page from "@/pages/public/login/page";

/**
 * Someone signed in, here or in another tab, goes on to the page that sent
 * them to sign in, or home.
 */
export const Route = createFileRoute("/login/")({
  beforeLoad: async ({ search }) => {
    if (await isSignedIn()) {
      const next = (search as Record<string, string | undefined>).next;
      throw redirect({ href: returnPath(next) ?? "/", replace: true });
    }
  },
  component: Page,
});
