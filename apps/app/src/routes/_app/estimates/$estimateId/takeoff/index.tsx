import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/estimates/$estimateId/takeoff/page";

export const Route = createFileRoute("/_app/estimates/$estimateId/takeoff/")({
  component: Page,
});
