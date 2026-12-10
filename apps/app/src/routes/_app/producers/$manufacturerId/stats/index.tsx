import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/producers/$manufacturerId/stats/page";

export const Route = createFileRoute("/_app/producers/$manufacturerId/stats/")({
  component: Page,
});
