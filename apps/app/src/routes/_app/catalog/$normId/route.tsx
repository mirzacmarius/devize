import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { createFileRoute } from "@tanstack/react-router";
import NormError from "@/pages/dashboard/catalog/$normId/error";

export const Route = createFileRoute("/_app/catalog/$normId")({
  loader: ({ context: { convex }, params }) => {
    const normId = params.normId as Id<"norms">;
    convex.prewarmQuery({ query: api.catalog.norms.get, args: { normId } });
  },
  errorComponent: NormError,
});
