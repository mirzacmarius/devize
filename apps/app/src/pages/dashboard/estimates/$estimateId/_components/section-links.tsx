import { api } from "@devize/backend/convex/_generated/api";
import { cn } from "@devize/ui/utils";
import { useQuery } from "convex/react";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Lei } from "@/components/amount";
import { formatDay, formatMoney, formatPercent } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { LINK_CLASS, NAV_CLASS } from "./section-links-frame";
import type { Estimate, Updates } from "./types";
import { useChecks } from "./use-checks";

// What sits above and over the Articole besides them, loaded after the page
// shows (estimate-page.tsx; byte budgets, ADR 0063).

/**
 * Once the total has scrolled away, the line that keeps it in sight: a long
 * Deviz is read a long way below its header. A phone has its bar at the foot.
 */
export function ScrolledBar({
  shown,
  code,
  title,
  total,
  unit,
}: {
  shown: boolean;
  code: string;
  title: string;
  total: string;
  // The rows under it are without TVA, so it says what this one is.
  unit: string;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "fixed inset-x-0 top-0 z-30 border-b border-border bg-panel transition-opacity duration-150 ease-out max-sm:hidden lg:left-sidebar lg:right-2 lg:top-2",
        shown ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <div className="mx-auto flex h-11 max-w-[1536px] items-center justify-between gap-6 px-4 md:px-8">
        <p className="m-0 min-w-0 truncate text-body">
          <span className="tabular-nums text-ink-3">{code}</span>
          <span className="ml-2 font-medium text-ink">{title}</span>
        </p>
        <p className="m-0 shrink-0 text-body-lg tabular-nums text-ink">
          {total} <span className="text-meta text-ink-3">{unit}</span>
        </p>
      </div>
    </div>
  );
}

/**
 * Until the rail sits beside the Articole it comes after them all: the way to
 * what's down there, by what the Deviz is at, and, once it's in execution, how
 * far along each part is.
 */
export function SectionLinks({
  estimate,
  updates,
}: {
  estimate: Estimate;
  updates: Updates | undefined;
}) {
  const { score: checksScore } = useChecks(estimate, updates);
  const t = useScopedI18n("estimate");
  const tOffer = useScopedI18n("offer");
  const locale = useCurrentLocale();
  const accepted = estimate.status === "accepted";
  const offer = useQuery(api.offers.offers.forEstimate, {
    estimateId: estimate._id,
  });
  const work = useQuery(
    api.progress.statements.forEstimate,
    accepted ? { estimateId: estimate._id } : "skip",
  );
  const billing = useQuery(
    api.invoices.invoices.forEstimate,
    accepted ? { estimateId: estimate._id } : "skip",
  );
  const sections = accepted
    ? (["progress", "invoices", "offer", "documents"] as const)
    : estimate.status === "draft"
      ? (["checks", "recap", "offer", "documents"] as const)
      : (["offer", "recap", "checks", "documents"] as const);
  const signedAt = offer?.signature?.signedAt ?? offer?.decidedAt;
  // Every cell says the same two things: what it is and where it stands.
  const cells: Record<
    (typeof sections)[number],
    { label?: string; value?: ReactNode }
  > = {
    progress: {
      value:
        work && work.statements.length > 0
          ? formatPercent(Math.round(work.executed.percent * 10) / 10, locale)
          : t("jump.noStatements"),
    },
    invoices: {
      label: billing?.accepted ? t("jump.toInvoice") : undefined,
      value: billing?.accepted ? (
        <Lei value={formatMoney(billing.remainingNet ?? 0, locale)} />
      ) : (
        "–"
      ),
    },
    checks: {
      label: estimate.status === "draft" ? t("checks.beforeOffer") : undefined,
      value: checksScore,
    },
    recap: { value: t("jump.recapValue") },
    offer: {
      value:
        offer === null || offer === undefined
          ? tOffer("notCreated")
          : offer.status === "accepted" && signedAt !== undefined
            ? tOffer("acceptedLead", { date: formatDay(signedAt, locale) })
            : tOffer(`status.${offer.status}`),
    },
    documents: { value: t("jump.documentsValue") },
  };
  return (
    <nav aria-label={t("jump.label")} className={NAV_CLASS}>
      {sections.map((section) => {
        const cell = cells[section];
        return (
          <a key={section} href={`#${section}`} className={LINK_CLASS}>
            <span className="grid min-w-0">
              <span className="truncate text-meta text-ink-3">
                {cell.label ?? t(`jump.${section}`)}
              </span>
              <span className="truncate text-body tabular-nums text-ink">
                {cell.value}
              </span>
            </span>
            <ChevronRight
              aria-hidden
              className="-mr-[5px] size-4 shrink-0 text-ink-3"
            />
          </a>
        );
      })}
    </nav>
  );
}
