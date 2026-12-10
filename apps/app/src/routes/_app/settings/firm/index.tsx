import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/settings/firm/page";

export const Route = createFileRoute("/_app/settings/firm/")({
  component: Page,
});
