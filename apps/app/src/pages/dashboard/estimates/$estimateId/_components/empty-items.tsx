import { Button } from "@devize/ui/button";
import { EmptyState } from "@devize/ui/empty-state";
import { Icons } from "@devize/ui/icons";
import { Plus } from "lucide-react";
import { useScopedI18n } from "@/locales/client";
import { panelIntent } from "./panels";
import type { Estimate, OpenPanel } from "./types";

/**
 * A Deviz without Articole, and the ways to start them. Only a new Deviz
 * shows it, so it loads after the page (line-items-card.tsx; byte budgets,
 * ADR 0063).
 */
export function EmptyItems({
  estimate,
  editable,
  open,
}: {
  estimate: Estimate;
  editable: boolean;
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const tProposal = useScopedI18n("proposal");
  return (
    <EmptyState
      icon={<Icons.Articles />}
      title={t("items.emptyTitle")}
      description={
        editable ? t("items.emptyDescription") : t("items.emptyLocked")
      }
      action={
        editable && (
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              variant="ai"
              {...panelIntent("proposal")}
              onClick={() => open({ kind: "proposal" })}
            >
              <Icons.AI aria-hidden />
              {estimate.kind === "tender"
                ? tProposal("emptyTenderAction")
                : tProposal("emptyAction")}
            </Button>
            <Button
              {...panelIntent("addNorm")}
              onClick={() => open({ kind: "addNorm" })}
            >
              <Plus aria-hidden />
              {t("items.addNorm")}
            </Button>
            <Button
              variant="outline"
              {...panelIntent("custom")}
              onClick={() => open({ kind: "custom" })}
            >
              {t("items.addCustom")}
            </Button>
          </div>
        )
      }
    />
  );
}
