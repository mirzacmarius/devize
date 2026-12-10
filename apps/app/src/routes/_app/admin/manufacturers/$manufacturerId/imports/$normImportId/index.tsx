import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/admin/manufacturers/$manufacturerId/imports/$normImportId/page";

export const Route = createFileRoute(
  "/_app/admin/manufacturers/$manufacturerId/imports/$normImportId/",
)({ component: Page });
