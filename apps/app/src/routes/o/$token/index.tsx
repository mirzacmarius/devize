import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/o/$token/page";

export const Route = createFileRoute("/o/$token/")({ component: Page });
