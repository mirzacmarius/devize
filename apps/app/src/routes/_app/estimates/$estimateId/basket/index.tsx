import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/estimates/$estimateId/basket/page";

export const Route = createFileRoute("/_app/estimates/$estimateId/basket/")({
  component: Page,
});
