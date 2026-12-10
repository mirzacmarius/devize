import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/producers/$manufacturerId/systems/page";

export const Route = createFileRoute(
  "/_app/producers/$manufacturerId/systems/",
)({ component: Page });
