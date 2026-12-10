import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/admin/settings/page";

export const Route = createFileRoute("/_app/admin/settings/")({
  component: Page,
});
