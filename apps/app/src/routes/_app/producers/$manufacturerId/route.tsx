import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { createFileRoute } from "@tanstack/react-router";
import ProfileError from "@/pages/dashboard/producers/$manufacturerId/error";

export const Route = createFileRoute("/_app/producers/$manufacturerId")({
  loader: ({ context: { convex }, params }) => {
    const manufacturerId = params.manufacturerId as Id<"manufacturers">;
    convex.prewarmQuery({
      query: api.producers.profiles.get,
      args: { manufacturerId },
    });
  },
  errorComponent: ProfileError,
});
