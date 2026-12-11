import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Breadcrumb, BreadcrumbLink } from "@devize/ui/breadcrumb";
import { PageHeader } from "@devize/ui/page-header";
import { useMutation, useQuery } from "convex/react";
import { Suspense, useEffect, useRef } from "react";
import { useFirm } from "@/components/firm-provider";
import { InvoiceStatusPill } from "@/components/invoice-status";
import { Link } from "@/components/link";
import { onIntent } from "@/components/on-intent";
import { Rail, RailList, RailSummary } from "@/components/rail-stat";
import { TotalHero } from "@/components/total-hero";
import { useRouteParam } from "@/components/use-route-param";
import { formatMoney, todayInput } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { InvoiceActions } from "./invoice-actions";
import { LinesCard } from "./lines-card";

// What shows only at one stage of the invoice's life, and the rail's list,
// load after the page shows (byte budgets, ADR 0063).
const ChecksCard = onIntent(() =>
  import("./checks-card").then((module) => module.ChecksCard),
);
const PaymentsCard = onIntent(() =>
  import("./payments-card").then((module) => module.PaymentsCard),
);
const HistoryCard = onIntent(() =>
  import("./history-card").then((module) => module.HistoryCard),
);
const EfacturaCard = onIntent(() =>
  import("./efactura-card").then((module) => module.EfacturaCard),
);
const RailCards = onIntent(() =>
  import("./rail-cards").then((module) => module.RailCards),
);

/**
 * A Factură: its lines and totals, the client it names, its dates and, while
 * it is a draft, the e-Factura checks to pass before issuing. Once issued it
 * is read-only: payments are recorded, the XML goes to ANAF.
 */
export function InvoicePage() {
  const invoiceId = useRouteParam("invoiceId") as Id<"invoices">;
  const t = useScopedI18n("invoices");
  const tc = useScopedI18n("common");
  const locale = useCurrentLocale();
  const { firm } = useFirm();
  const invoice = useQuery(api.invoices.invoices.get, { invoiceId });
  const setActive = useMutation(api.accounts.organizations.setActive);
  const synced = useRef<string | null>(null);

  // A link to another of the user's firms' invoices switches to that firm.
  useEffect(() => {
    if (!invoice || synced.current === invoice._id) {
      return;
    }
    synced.current = invoice._id;
    if (invoice.organizationId !== firm._id) {
      void setActive({ organizationId: invoice.organizationId });
    }
  }, [invoice, firm._id, setActive]);

  if (invoice === undefined) {
    return <p className="m-0 text-body text-ink-3">{tc("loading")}</p>;
  }

  const draft = invoice.status === "draft";
  const live = invoice.status === "issued" || invoice.status === "paid";
  const title = invoice.code ?? t("page.draft");
  const overdue = invoice.status === "issued" && invoice.dueDate < todayInput();

  return (
    <>
      <PageHeader
        breadcrumb={
          <Breadcrumb aria-label={t("page.breadcrumb")}>
            <BreadcrumbLink asChild>
              <Link href="/invoices">{t("page.breadcrumbList")}</Link>
            </BreadcrumbLink>
          </Breadcrumb>
        }
        title={title}
        status={<InvoiceStatusPill status={invoice.status} overdue={overdue} />}
        description={[
          t(`kind.${invoice.kind}`),
          invoice.buyer.name || tc("notSet"),
          invoice.estimate && t("page.deviz", { code: invoice.estimate.code }),
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={<InvoiceActions invoice={invoice} />}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_theme(spacing.rail)] xl:gap-x-11">
        <div className="grid min-w-0 gap-6">
          <TotalHero
            label={t("page.total")}
            total={formatMoney(invoice.totals.total, locale)}
            note={t("page.withoutVat", {
              total: formatMoney(invoice.totals.net, locale),
            })}
          />
          <LinesCard invoice={invoice} />
          <Suspense fallback={null}>
            {invoice.status === "issued" && (
              <PaymentsCard.Component invoice={invoice} />
            )}
            {!draft && <HistoryCard.Component invoice={invoice} />}
          </Suspense>
        </div>
        <Rail>
          <RailSummary>
            <Suspense fallback={null}>
              {draft && <ChecksCard.Component invoice={invoice} />}
              {live && <EfacturaCard.Component invoice={invoice} />}
            </Suspense>
          </RailSummary>
          <RailList>
            <Suspense fallback={null}>
              <RailCards.Component invoice={invoice} />
            </Suspense>
          </RailList>
        </Rail>
      </div>
    </>
  );
}
