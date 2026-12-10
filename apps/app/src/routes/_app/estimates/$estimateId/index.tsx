import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/estimates/$estimateId/page";

export const Route = createFileRoute("/_app/estimates/$estimateId/")({
  component: Page,
});
