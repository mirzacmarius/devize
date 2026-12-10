import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/dashboard/rates/page";

export const Route = createFileRoute("/_app/rates/")({ component: Page });
