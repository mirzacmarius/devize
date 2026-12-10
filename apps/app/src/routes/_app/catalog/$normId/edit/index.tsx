import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/catalog/$normId/edit/page";

export const Route = createFileRoute("/_app/catalog/$normId/edit/")({
  component: Page,
});
