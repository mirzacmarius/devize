import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/estimates/$estimateId/materials/page";

export const Route = createFileRoute("/_app/estimates/$estimateId/materials/")({
  component: Page,
});
