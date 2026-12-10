import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/home-page";
import { siteDescription } from "@/content/site";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/")({
  head: () => pageHead({ description: siteDescription, path: "/" }),
  component: HomePage,
});
