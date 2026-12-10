import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/clients/page";

export const Route = createFileRoute("/_app/clients/")({ component: Page });
