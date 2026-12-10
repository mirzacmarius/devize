import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/admin/manufacturers/$manufacturerId/page";

export const Route = createFileRoute(
  "/_app/admin/manufacturers/$manufacturerId/",
)({ component: Page });
