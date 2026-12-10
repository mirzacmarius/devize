import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/home-page";
import { siteDescription } from "@/content/site";
import { pageHead } from "@/lib/head";

/**
 * The home page for someone signed in, whose "/" opens the app (ADR 0057).
 * Its canonical address is "/", where search engines find it.
 */
export const Route = createFileRoute("/home")({
  head: () => pageHead({ description: siteDescription, path: "/" }),
  component: HomePage,
});
