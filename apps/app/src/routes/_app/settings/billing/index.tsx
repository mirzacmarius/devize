import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/settings/billing/page";

export const Route = createFileRoute("/_app/settings/billing/")({
  component: Page,
});
