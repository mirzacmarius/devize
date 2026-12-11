import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Breadcrumb, BreadcrumbLink } from "@devize/ui/breadcrumb";
import { PageHeader } from "@devize/ui/page-header";
import { useMutation, useQuery } from "convex/react";
import { Suspense, useEffect, useRef, useState } from "react";
import { EstimateStatusPill } from "@/components/estimate-status";
import { useFirm } from "@/components/firm-provider";
import { Link } from "@/components/link";
import { OnceShown, onIntent, useIdlePreload } from "@/components/on-intent";
import { TotalHero } from "@/components/total-hero";
import { useRouteParam } from "@/components/use-route-param";
import { useScrolledPast } from "@/components/use-scrolled-past";
import {
  estimateCode,
  formatCalendarDate,
  formatDay,
  formatMoney,
} from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { EstimateActions } from "./estimate-actions";
import { LineItemsCard } from "./line-items-card";
import { loadPanels } from "./panels";
import { SectionLinksFrame } from "./section-links-frame";
import type { Panel } from "./types";

// What the page shows besides its Articole loads after it shows: the rail,
// the Recapitulație under the Articole, and Devize AI's banner (byte budgets,
// ADR 0063).
const EstimateRail = onIntent(() =>
  import("./estimate-rail").then((module) => module.EstimateRail),
);
const RecapCard = onIntent(() =>
  import("./recap-card").then((module) => module.RecapCard),
);
const SectionLinks = onIntent(() =>
  import("./section-links").then((module) => module.SectionLinks),
);
const ScrolledBar = onIntent(() =>
  import("./section-links").then((module) => module.ScrolledBar),
);
// The sheets and dialogs, from the first one that opens (panels.tsx).
const EstimatePanels = onIntent(() =>
  loadPanels().then((module) => module.EstimatePanels),
);
const ProposalBanner = onIntent(() =>
  import("../_proposal/proposal-banner").then(
    (module) => module.ProposalBanner,
  ),
);

/**
 * A Deviz: its line items by section, the Recapitulație and, on the right,
 * the checks to pass before it goes to the client. A sent Deviz is read-only.
 */
export function EstimatePage() {
  const estimateId = useRouteParam("estimateId") as Id<"estimates">;
  const t = useScopedI18n("estimate");
  const tc = useScopedI18n("common");
  const locale = useCurrentLocale();
  const { firm } = useFirm();
  const estimate = useQuery(api.estimates.estimates.get, { estimateId });
  const updates = useQuery(api.estimates.estimates.checkUpdates, {
    estimateId,
  });
  // What the checks read (use-checks.ts), asked for from the start, so the
  // rail and the links have it when they arrive.
  useQuery(api.proposals.omissions.latest, { estimateId });
  useQuery(
    api.accounts.organizations.get,
    estimate ? { organizationId: estimate.organizationId } : "skip",
  );
  const setActive = useMutation(api.accounts.organizations.setActive);
  const [panel, setPanel] = useState<Panel | null>(null);
  const synced = useRef<string | null>(null);
  const hero = useRef<HTMLDivElement>(null);
  const pastHero = useScrolledPast(hero, estimate !== undefined);
  useIdlePreload(EstimatePanels.preload);

  // A link to a Deviz of another of the user's firms switches to that firm,
  // once, so the clients and rates offered here are the Deviz's own.
  useEffect(() => {
    if (!estimate || synced.current === estimate._id) {
      return;
    }
    synced.current = estimate._id;
    if (estimate.organizationId !== firm._id) {
      void setActive({ organizationId: estimate.organizationId });
    }
  }, [estimate, firm._id, setActive]);

  if (estimate === undefined) {
    return <p className="m-0 text-body text-ink-3">{tc("loading")}</p>;
  }

  const editable = estimate.lockedAt === undefined;
  const code = estimateCode(estimate.number, estimate.revision);
  const total = formatMoney(estimate.totals.total, locale);
  const withoutVat = t("summary.withoutVat", {
    total: formatMoney(estimate.totals.subtotal, locale),
  });
  const { status } = estimate;
  const statusPill = <EstimateStatusPill long status={status} />;
  // Since when it stands where it stands, once it has moved at all.
  const statusDay =
    status === "sent"
      ? estimate.lockedAt
      : status === "accepted" || status === "rejected"
        ? estimate.updatedAt
        : undefined;

  return (
    <>
      <Suspense fallback={null}>
        <ScrolledBar.Component
          shown={pastHero}
          code={code}
          title={estimate.title}
          total={total}
          unit={t("summary.unit")}
        />
      </Suspense>
      <div className="grid min-w-0 gap-x-4 gap-y-3 sm:gap-y-5 md:grid-cols-[minmax(0,1fr)_auto]">
        <PageHeader
          breadcrumb={
            <Breadcrumb aria-label={t("breadcrumb")}>
              <BreadcrumbLink asChild>
                <Link href="/estimates">{t("breadcrumbList")}</Link>
              </BreadcrumbLink>
            </Breadcrumb>
          }
          title={estimate.title}
          // The line opens with where it stands and since when.
          status={
            <>
              {statusPill}
              {statusDay !== undefined && (
                <span className="max-sm:hidden">
                  {" "}
                  {formatDay(statusDay, locale)}
                </span>
              )}
            </>
          }
          description={
            <>
              <span className="whitespace-nowrap">{code}</span>
              {" · "}
              {estimate.client?.name ?? t("noClient")}
              {/* A phone keeps the line to one row; the Deviz's data has the date. */}
              <span className="max-sm:hidden">
                {" · "}
                <span className="whitespace-nowrap">
                  {t("pricesOf", {
                    date: formatCalendarDate(estimate.priceDate, locale),
                  })}
                </span>
              </span>
            </>
          }
        />
        {/* Beside the title; on a phone, in a bar at the screen's foot, with the
            total once the one above has scrolled away. */}
        <div className="flex flex-wrap items-center gap-2 max-sm:foot-bar max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:flex-nowrap max-sm:[&>*]:h-11 max-sm:[&>*]:min-w-11 max-sm:bg-card max-sm:px-4 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:pt-3 sm:order-last md:order-none md:self-start md:pt-7">
          {pastHero && (
            <div className="min-w-0 flex-1 max-sm:!h-auto sm:hidden">
              <p className="m-0 truncate text-body-lg font-medium tabular-nums text-ink">
                {total}{" "}
                <span className="text-meta font-normal text-ink-3">lei</span>
              </p>
              <p className="m-0 truncate text-meta tabular-nums text-ink-3">
                {withoutVat}
              </p>
            </div>
          )}
          <EstimateActions
            estimate={estimate}
            updates={updates}
            open={setPanel}
            fill={!pastHero}
          />
        </div>
      </div>
      {/* The Articole's bands hang 12px past it: the rail keeps 44px from
          them. */}
      <div className="grid items-start gap-6 max-sm:pb-20 xl:grid-cols-[minmax(0,1fr)_theme(spacing.rail)] xl:gap-x-14">
        <div className="grid min-w-0 gap-6">
          {/* Level with the rail's top: the two things the page comes down to. */}
          <div ref={hero}>
            <TotalHero
              label={t("summary.total")}
              total={total}
              note={withoutVat}
            />
          </div>
          <Suspense fallback={<SectionLinksFrame />}>
            <SectionLinks.Component estimate={estimate} updates={updates} />
          </Suspense>
          {editable && (
            <Suspense fallback={null}>
              <ProposalBanner.Component
                estimateId={estimate._id}
                onOpen={() => setPanel({ kind: "proposal" })}
              />
            </Suspense>
          )}
          <LineItemsCard
            estimate={estimate}
            updates={updates}
            editable={editable}
            open={setPanel}
          />
          <Suspense fallback={null}>
            <RecapCard.Component
              estimate={estimate}
              editable={editable}
              open={setPanel}
            />
          </Suspense>
        </div>
        {/* The rail, beside the Articole from 1280 px, under them before:
            it loads after the page shows. */}
        <Suspense fallback={null}>
          <EstimateRail.Component
            estimate={estimate}
            updates={updates}
            editable={editable}
            open={setPanel}
          />
        </Suspense>
      </div>

      <OnceShown when={panel !== null}>
        <EstimatePanels.Component
          estimate={estimate}
          panel={panel}
          setPanel={setPanel}
        />
      </OnceShown>
    </>
  );
}
