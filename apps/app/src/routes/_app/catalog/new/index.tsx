import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/catalog/new/page";

export const Route = createFileRoute("/_app/catalog/new/")({ component: Page });
