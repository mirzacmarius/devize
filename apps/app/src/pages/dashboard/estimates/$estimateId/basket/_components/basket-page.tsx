import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import {
  planBasket,
  type StoreFees,
  singleStore,
} from "@devize/backend/convex/prices/basketPlan";
import type { Store } from "@devize/backend/convex/prices/resolve";
import { storeKeys } from "@devize/backend/convex/prices/stores";
import {
  Breadcrumb,
  BreadcrumbLink,
  BreadcrumbSeparator,
} from "@devize/ui/breadcrumb";
import { EmptyState } from "@devize/ui/empty-state";
import { Icons } from "@devize/ui/icons";
import { PageHeader } from "@devize/ui/page-header";
import { useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { Link } from "@/components/link";
import { OnceShown, onIntent, useIdlePreload } from "@/components/on-intent";
import { useRouteParam } from "@/components/use-route-param";
import { estimateCode } from "@/lib/format";
import { useScopedI18n } from "@/locales/client";
import { linesOf } from "./basket-view";
import { MaterialsCard } from "./materials-card";
import { PlanCard } from "./plan-card";
import { StoresCard } from "./stores-card";
import type { BasketPanel } from "./types";

// The dialogs load once the page is idle, or when one opens first (byte
// budgets, ADR 0063).
const FeeDialog = onIntent(() =>
  import("./fee-dialog").then((module) => module.FeeDialog),
);
const LinkDialog = onIntent(() =>
  import("./link-dialog").then((module) => module.LinkDialog),
);
const OfferDialog = onIntent(() =>
  import("./offer-dialog").then((module) => module.OfferDialog),
);

/**
 * The Coș: a Deviz's materials with each store's price, and the cheapest way
 * to buy them, delivery included. Leaving a store out plans again at once.
 */
export function BasketPage() {
  const estimateId = useRouteParam("estimateId") as Id<"estimates">;
  useIdlePreload(FeeDialog.preload, LinkDialog.preload, OfferDialog.preload);
  const t = useScopedI18n("prices.basket");
  const tEstimate = useScopedI18n("estimate");
  const tc = useScopedI18n("common");
  const basket = useQuery(api.prices.basket.forEstimate, { estimateId });
  const [leaveOut, setLeaveOut] = useState<Store[]>([]);
  const [panel, setPanel] = useState<BasketPanel | null>(null);

  const plans = useMemo(() => {
    if (!basket) {
      return null;
    }
    const fees: StoreFees = Object.fromEntries(
      basket.storeFees.map((row) => [
        row.store,
        { fee: row.fee, freeFrom: row.freeFrom },
      ]),
    );
    const lines = linesOf(basket.materials);
    return {
      fees,
      plan: planBasket(lines, fees, leaveOut),
      singles: storeKeys.map((store) => ({
        store,
        ...singleStore(lines, store, fees),
      })),
    };
  }, [basket, leaveOut]);

  if (basket === undefined || !plans) {
    return <p className="m-0 text-body text-ink-3">{tc("loading")}</p>;
  }

  const { estimate } = basket;
  const code = estimateCode(estimate.number, estimate.revision);
  const close = () => setPanel(null);
  const toggle = (store: Store, used: boolean) =>
    setLeaveOut((current) =>
      used ? current.filter((other) => other !== store) : [...current, store],
    );

  return (
    <>
      <PageHeader
        breadcrumb={
          <Breadcrumb aria-label={tEstimate("breadcrumb")}>
            <BreadcrumbLink asChild>
              <Link href="/estimates">{tEstimate("breadcrumbList")}</Link>
            </BreadcrumbLink>
            <BreadcrumbSeparator />
            <BreadcrumbLink asChild>
              <Link href={`/estimates/${estimate._id}`}>{code}</Link>
            </BreadcrumbLink>
          </Breadcrumb>
        }
        title={t("title")}
        description={t("description", { title: estimate.title })}
      />
      {basket.materials.length === 0 ? (
        <EmptyState
          icon={<Icons.Prices />}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
        />
      ) : (
        <div className="grid min-w-0 gap-6">
          <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <PlanCard
              basket={basket}
              plan={plans.plan}
              singles={plans.singles}
            />
            <StoresCard
              basket={basket}
              plan={plans.plan}
              singles={plans.singles}
              leaveOut={leaveOut}
              onToggle={toggle}
              open={setPanel}
            />
          </div>
          <MaterialsCard
            basket={basket}
            plan={plans.plan}
            leaveOut={leaveOut}
            open={setPanel}
          />
        </div>
      )}

      <OnceShown when={panel?.kind === "link" || panel?.kind === "typed"}>
        <LinkDialog.Component
          organizationId={estimate.organizationId}
          panel={
            panel?.kind === "link" || panel?.kind === "typed" ? panel : null
          }
          onClose={close}
          onTypePrice={(material, store) =>
            setPanel({ kind: "typed", material, store })
          }
        />
      </OnceShown>
      <OnceShown when={panel?.kind === "offer"}>
        <OfferDialog.Component
          organizationId={estimate.organizationId}
          panel={panel?.kind === "offer" ? panel : null}
          onClose={close}
          onReplace={(material, store) =>
            setPanel({ kind: "link", material, store })
          }
        />
      </OnceShown>
      <OnceShown when={panel?.kind === "fee"}>
        <FeeDialog.Component
          organizationId={estimate.organizationId}
          store={panel?.kind === "fee" ? panel.store : null}
          current={panel?.kind === "fee" ? plans.fees[panel.store] : undefined}
          onClose={close}
        />
      </OnceShown>
    </>
  );
}
