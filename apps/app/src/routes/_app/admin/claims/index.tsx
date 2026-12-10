import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/admin/claims/page";

export const Route = createFileRoute("/_app/admin/claims/")({
  component: Page,
});
