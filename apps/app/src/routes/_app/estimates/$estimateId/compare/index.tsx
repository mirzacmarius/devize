import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/estimates/$estimateId/compare/page";

export const Route = createFileRoute("/_app/estimates/$estimateId/compare/")({
  component: Page,
});
