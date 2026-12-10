import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/catalog/$normId/page";

export const Route = createFileRoute("/_app/catalog/$normId/")({
  component: Page,
});
