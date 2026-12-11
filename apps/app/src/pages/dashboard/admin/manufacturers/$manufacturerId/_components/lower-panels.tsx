import type { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import { ClaimPanel } from "./claim-panel";
import { DetailsPanel } from "./details-panel";
import { ErasuresPanel } from "./erasures-panel";
import { ExcludePanel } from "./exclude-panel";
import { ImportsPanel } from "./imports-panel";
import { JobsPanel } from "./jobs-panel";
import { RelationshipPanel } from "./relationship-panel";
import { ThanksPanel } from "./thanks-panel";

type Data = NonNullable<FunctionReturnType<typeof api.manufacturers.admin.get>>;

/**
 * The right column under the first email: follow-ups and replies, norm
 * imports, the thank-you and the claim.
 */
export function LaterPanels({
  manufacturerId,
  data,
}: {
  manufacturerId: Id<"manufacturers">;
  data: Data;
}) {
  const { manufacturer } = data;
  const thanks = data.messages.filter(
    (candidate) => candidate.step === "thanks",
  );
  const relationship = data.messages.filter(
    (candidate) =>
      candidate.step === "followup_1" ||
      candidate.step === "followup_2" ||
      candidate.step === "reply",
  );
  const sentTo = data.messages.find(
    (candidate) => candidate.step === "initial" && candidate.status === "sent",
  )?.to;
  return (
    <>
      <RelationshipPanel
        manufacturerId={manufacturerId}
        messages={relationship}
        contacts={data.contacts}
      />
      <ImportsPanel
        manufacturerId={manufacturerId}
        normImports={data.normImports}
        keptConsents={manufacturer.keptConsents ?? []}
      />
      <ThanksPanel
        manufacturer={manufacturer}
        messages={thanks}
        contacts={data.contacts}
        suggestedTo={sentTo}
      />
      <ClaimPanel manufacturerId={manufacturerId} />
    </>
  );
}

/** Under both columns: erasures, the record's details, jobs, exclusion. */
export function BottomPanels({ data }: { data: Data }) {
  const { manufacturer } = data;
  return (
    <>
      <ErasuresPanel erasures={data.erasures} />
      <DetailsPanel manufacturer={manufacturer} />
      <JobsPanel jobs={data.jobs} />
      <ExcludePanel manufacturer={manufacturer} contacts={data.contacts} />
    </>
  );
}
