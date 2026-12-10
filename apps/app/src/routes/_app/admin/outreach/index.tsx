import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/admin/outreach/page";

export const Route = createFileRoute("/_app/admin/outreach/")({
  component: Page,
});
