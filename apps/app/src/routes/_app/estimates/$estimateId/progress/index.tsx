import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/estimates/$estimateId/progress/page";

export const Route = createFileRoute("/_app/estimates/$estimateId/progress/")({
  component: Page,
});
