import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/invite/$token/page";

export const Route = createFileRoute("/invite/$token/")({ component: Page });
