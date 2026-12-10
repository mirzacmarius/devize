import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/invoices/page";

export const Route = createFileRoute("/_app/invoices/")({ component: Page });
