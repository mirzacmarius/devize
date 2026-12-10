import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/onboarding/page";

export const Route = createFileRoute("/onboarding/")({ component: Page });
