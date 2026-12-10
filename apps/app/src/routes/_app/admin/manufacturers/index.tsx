import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/admin/manufacturers/page";

export const Route = createFileRoute("/_app/admin/manufacturers/")({
  component: Page,
});
