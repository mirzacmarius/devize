import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/catalog/page";

export const Route = createFileRoute("/_app/catalog/")({ component: Page });
