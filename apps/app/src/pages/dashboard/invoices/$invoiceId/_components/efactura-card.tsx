import { Card, CardContent, CardHeader, CardTitle } from "@devize/ui/card";
import { TriangleAlert } from "lucide-react";
import { lazy, Suspense } from "react";
import { FoldCard } from "@/components/fold-card";
import { EfacturaPill } from "@/components/invoice-status";
import { formatCalendarDate, todayInput } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import type { Invoice } from "./types";
import { XmlButton } from "./xml-button";

// Sending from Devize, ANAF's answer and the sendings so far come a moment
// after the page (byte budgets, ADR 0056); until then, the XML way.
const EfacturaSending = lazy(() => import("./efactura-sending"));

/** Whether ANAF itself has the invoice: sent to its real system, not rejected. */
export function atAnaf(efactura: Invoice["efactura"]): boolean {
  return (
    (efactura.environment ?? "prod") === "prod" &&
    (efactura.status === "uploading" ||
      efactura.status === "processing" ||
      efactura.status === "accepted")
  );
}

/** Accepted by ANAF's real system: nothing left to do. */
function settledAt(efactura: Invoice["efactura"]): boolean {
  return (
    efactura.status === "accepted" &&
    (efactura.environment ?? "prod") === "prod"
  );
}

/** What's known about an invoice's way to ANAF, wherever it's shown. */
function useEfacturaParts(invoice: Invoice) {
  const t = useScopedI18n("invoices.efactura");
  const locale = useCurrentLocale();
  const { efactura } = invoice;
  const live = invoice.status === "issued" || invoice.status === "paid";

  const deadline = live && (
    <div className="grid gap-0.5">
      <span className="text-body text-ink">
        {t("deadline", {
          date: formatCalendarDate(efactura.deadline, locale),
        })}
      </span>
      <span className="text-meta text-ink-3">{t("deadlineHint")}</span>
    </div>
  );
  const identifiers = (efactura.uploadIndex || efactura.downloadId) && (
    <p className="m-0 grid gap-0.5 text-meta tabular-nums text-ink-3">
      {efactura.uploadIndex && (
        <span>{t("uploadIndex", { index: efactura.uploadIndex })}</span>
      )}
      {efactura.downloadId && (
        <span>{t("downloadId", { id: efactura.downloadId })}</span>
      )}
    </p>
  );
  return { deadline, identifiers };
}

/**
 * Where an issued invoice stands with ANAF's e-Factura: the deadline to send
 * it, sending it from Devize or the XML to upload in SPV, and what ANAF
 * answered. Once ANAF has accepted it there's nothing left to do: that's a
 * row under the rail's frame, not a frame.
 */
export function EfacturaCard({ invoice }: { invoice: Invoice }) {
  const t = useScopedI18n("invoices.efactura");
  const { deadline, identifiers } = useEfacturaParts(invoice);
  const { efactura } = invoice;
  const live = invoice.status === "issued" || invoice.status === "paid";
  const late = live && !atAnaf(efactura) && efactura.deadline < todayInput();
  const settled = settledAt(efactura);
  const errors = efactura.errors ?? [];
  const failed = errors.length > 0;

  if (settled && !failed) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        {live && (
          <EfacturaPill
            status={efactura.status}
            environment={efactura.environment}
            late={late && efactura.status === "not_sent"}
          />
        )}
      </CardHeader>
      <CardContent>
        {!settled && deadline}
        {late && (
          <p role="alert" className="m-0 flex gap-2 text-body text-ink">
            <TriangleAlert
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-warning"
            />
            {t("overdue")}
          </p>
        )}
        {!settled && identifiers}
        {failed && (
          <div className="grid gap-1">
            <span className="text-meta text-danger">{t("errors")}</span>
            <ul className="m-0 grid list-disc gap-1 pl-4 text-meta text-ink-2">
              {errors.map((error) => (
                <li key={error} className="[overflow-wrap:anywhere]">
                  {error}
                </li>
              ))}
            </ul>
          </div>
        )}
        {live && (
          <Suspense
            fallback={
              <>
                {efactura.status === "not_sent" && (
                  <p className="m-0 text-body text-ink-2">{t("manual")}</p>
                )}
                {!settled && (
                  <div>
                    <XmlButton
                      invoice={invoice}
                      primary={efactura.status === "not_sent"}
                    />
                  </div>
                )}
              </>
            }
          >
            <EfacturaSending invoice={invoice} placement="card" />
          </Suspense>
        )}
      </CardContent>
    </Card>
  );
}

/** Once ANAF has accepted it: the answer, and the rest a row to open now and then. */
export function EfacturaDetails({ invoice }: { invoice: Invoice }) {
  const t = useScopedI18n("invoices.efactura");
  const { deadline, identifiers } = useEfacturaParts(invoice);
  if (!settledAt(invoice.efactura)) {
    return null;
  }
  return (
    <FoldCard
      title={t("title")}
      lead={<EfacturaPill status={invoice.efactura.status} />}
    >
      {deadline}
      {identifiers}
      <Suspense
        fallback={
          <div>
            <XmlButton invoice={invoice} primary={false} />
          </div>
        }
      >
        <EfacturaSending invoice={invoice} placement="details" />
      </Suspense>
    </FoldCard>
  );
}
