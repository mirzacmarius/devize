import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/admin/catalog/page";

export const Route = createFileRoute("/_app/admin/catalog/")({
  component: Page,
});
