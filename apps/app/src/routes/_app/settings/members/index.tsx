import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/settings/members/page";

export const Route = createFileRoute("/_app/settings/members/")({
  component: Page,
});
