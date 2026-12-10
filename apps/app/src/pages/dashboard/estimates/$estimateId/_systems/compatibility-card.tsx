import { api } from "@devize/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { FoldCard } from "@/components/fold-card";
import { onIntent } from "@/components/on-intent";
import { useScopedI18n } from "@/locales/client";
import type { Estimate } from "../_components/types";

// What the row holds loads as someone is about to open it, or at once when
// it has something to say.
const CompatibilityBody = onIntent(() =>
  import("./compatibility-body").then((module) => module.CompatibilityBody),
);

/**
 * Sisteme compatibile on a Deviz's page: the materials that don't suit
 * where an Articol is done, each with why and the swap or norm that fixes
 * it, and what the systems the Deviz started still lack. What the firm hides
 * stays hidden in the Deviz's revisions.
 */
export function CompatibilityCard({
  estimate,
  editable,
}: {
  estimate: Estimate;
  editable: boolean;
}) {
  const t = useScopedI18n("compatibility");
  const check = useQuery(api.systems.check.forEstimate, {
    estimateId: estimate._id,
  });

  const open = (check?.findings ?? []).filter((finding) => !finding.dismissed);
  const openRest = (check?.rest ?? []).filter(
    (suggestion) => !suggestion.dismissed,
  );
  const errors = open.filter((finding) => finding.severity === "error").length;
  const warnings = open.length - errors;

  const lead =
    check === undefined || estimate.lineItems.length === 0
      ? null
      : errors > 0 || warnings > 0
        ? [
            errors > 0 ? t("errors", { count: errors }) : "",
            warnings > 0 ? t("warnings", { count: warnings }) : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : openRest.length > 0
          ? t("rest.lead", { count: openRest.length })
          : t("clearLead");

  return (
    <FoldCard
      title={t("title")}
      lead={lead}
      attention={errors > 0 || warnings > 0}
      preload={CompatibilityBody.preload}
    >
      <CompatibilityBody.Component
        estimate={estimate}
        editable={editable}
        check={check}
      />
    </FoldCard>
  );
}
