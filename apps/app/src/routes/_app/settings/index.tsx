import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/settings/page";

export const Route = createFileRoute("/_app/settings/")({ component: Page });
