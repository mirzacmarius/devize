import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/producers/$manufacturerId/page";

export const Route = createFileRoute("/_app/producers/$manufacturerId/")({
  component: Page,
});
