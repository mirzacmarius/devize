import { api } from "@devize/backend/convex/_generated/api";
import { createFileRoute } from "@tanstack/react-router";
import Page from "@/pages/prezentare/$token/page";

/**
 * The page presenting Devize to a Producător, which the answer to its reply
 * links to (ADR 0058). Anyone with the link opens it, without an account.
 */
export const Route = createFileRoute("/prezentare/$token/")({
  loader: ({ context: { convex }, params }) => {
    convex.prewarmQuery({
      query: api.producerAgent.presentations.view,
      args: { token: params.token },
    });
  },
  component: Page,
});
