import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/invoices/$invoiceId/page";

export const Route = createFileRoute("/_app/invoices/$invoiceId/")({
  component: Page,
});
