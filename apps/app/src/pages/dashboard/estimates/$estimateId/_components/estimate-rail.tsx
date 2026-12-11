import { DocumentsCard } from "@/components/documents/documents-card";
import { RailGroup, RailLabel } from "@/components/fold-card";
import { Rail, RailList, RailSummary } from "@/components/rail-stat";
import { useScopedI18n } from "@/locales/client";
import { InvoicesCard, InvoicesRow } from "../_invoices/invoices-card";
import { PackagingCard } from "../_materials/packaging-card";
import { OfferCard } from "../_offer/offer-card";
import { ProgressCard } from "../_progress/progress-card";
import { CompatibilityCard } from "../_systems/compatibility-card";
import { TakeoffCard } from "../_takeoff/takeoff-card";
import { ChecksCard } from "./checks-card";
import { DetailsCard } from "./details-card";
import { RevisionsCard } from "./revisions-card";
import type { Estimate, OpenPanel, Updates } from "./types";
import { useChecks } from "./use-checks";

/**
 * The Deviz's rail: what comes next for where it's at, then its preparation
 * and its records in a quiet list of rows.
 */
export function EstimateRail({
  estimate,
  updates,
  editable,
  open,
}: {
  estimate: Estimate;
  updates: Updates | undefined;
  editable: boolean;
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const { checks, score: checksScore } = useChecks(estimate, updates);
  const { status } = estimate;

  // The rail leads with what comes next for where this Deviz is at.
  const rail = {
    checks: (
      <ChecksCard
        key="checks"
        estimate={estimate}
        checks={checks}
        updates={updates}
        editable={editable}
        open={open}
        folded={status !== "draft"}
      />
    ),
    offer: (
      <OfferCard
        key="offer"
        estimate={estimate}
        onCreate={() => open({ kind: "offer" })}
      />
    ),
    progress: <ProgressCard key="progress" estimate={estimate} />,
    invoices: <InvoicesCard key="invoices" estimate={estimate} />,
  };
  const preparation = (
    <>
      <CompatibilityCard estimate={estimate} editable={editable} />
      <TakeoffCard estimate={estimate} />
    </>
  );
  const packaging = <PackagingCard estimateId={estimate._id} />;
  const records = (
    <>
      <DocumentsCard estimate={estimate} />
      <DetailsCard estimate={estimate} editable={editable} open={open} />
      <RevisionsCard estimate={estimate} />
    </>
  );

  return (
    // Stays in sight beside a long Deviz, under the bar that keeps the total.
    <Rail sticky>
      {/* What the Deviz is at first; the rest in a quiet list of rows. */}
      <RailSummary>
        {status === "accepted"
          ? rail.progress
          : status === "draft"
            ? rail.checks
            : rail.offer}
        {rail.invoices}
      </RailSummary>
      {/* While it's a draft, its preparation is the work; once it has left,
          one row under the same label. */}
      <RailList>
        {status === "draft" ? (
          <>
            <RailLabel>{t("rail.preparation")}</RailLabel>
            {preparation}
            {packaging}
            <RailLabel>{t("rail.records")}</RailLabel>
          </>
        ) : (
          <>
            <RailLabel>{t("rail.preparation")}</RailLabel>
            <RailGroup title={t("rail.preparationRow")} lead={checksScore}>
              {rail.checks}
              {preparation}
              {packaging}
            </RailGroup>
            <RailLabel>{t("rail.records")}</RailLabel>
          </>
        )}
        <InvoicesRow estimate={estimate} />
        {(status === "draft" || status === "accepted") && rail.offer}
        {records}
      </RailList>
    </Rail>
  );
}
