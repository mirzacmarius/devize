import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/prices/page";

export const Route = createFileRoute("/_app/prices/")({ component: Page });
