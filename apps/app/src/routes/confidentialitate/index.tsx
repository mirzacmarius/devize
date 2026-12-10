import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/public/confidentialitate/page";

export const Route = createFileRoute("/confidentialitate/")({
  component: Page,
});
