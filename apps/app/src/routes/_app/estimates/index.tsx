import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/estimates/page";

export const Route = createFileRoute("/_app/estimates/")({ component: Page });
