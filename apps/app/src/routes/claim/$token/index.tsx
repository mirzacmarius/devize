import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/claim/$token/page";

export const Route = createFileRoute("/claim/$token/")({ component: Page });
