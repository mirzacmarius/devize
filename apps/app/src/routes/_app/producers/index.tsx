import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/producers/page";

export const Route = createFileRoute("/_app/producers/")({ component: Page });
