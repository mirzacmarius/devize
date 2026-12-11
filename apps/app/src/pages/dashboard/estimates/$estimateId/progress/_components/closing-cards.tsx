import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { GuaranteeCard } from "./guarantee-card";
import { ReceptionsCard } from "./receptions-card";
import type { Works } from "./types";

/**
 * The end of the works, under the Situații de lucrări: the Garanție de bună
 * execuție and the two Procese-verbale de recepție.
 */
export function ClosingCards({
  estimateId,
  works,
}: {
  estimateId: Id<"estimates">;
  works: Works;
}) {
  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-2">
      <GuaranteeCard estimateId={estimateId} />
      <ReceptionsCard works={works} />
    </div>
  );
}
