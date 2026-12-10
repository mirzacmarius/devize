import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { createFileRoute } from "@tanstack/react-router";
import EstimateError from "@/pages/dashboard/estimates/$estimateId/error";

/** A Deviz and its pages: lucrări, antemăsurătoare, materiale, coș… */
export const Route = createFileRoute("/_app/estimates/$estimateId")({
  loader: ({ context: { convex }, params }) => {
    const estimateId = params.estimateId as Id<"estimates">;
    convex.prewarmQuery({
      query: api.estimates.estimates.get,
      args: { estimateId },
    });
  },
  errorComponent: EstimateError,
});
