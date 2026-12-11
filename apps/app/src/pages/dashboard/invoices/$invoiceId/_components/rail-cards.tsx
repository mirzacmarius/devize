import { LinkCard } from "@/components/fold-card";
import { useScopedI18n } from "@/locales/client";
import { BuyerCard } from "./buyer-card";
import { DetailsCard } from "./details-card";
import { EfacturaDetails } from "./efactura-card";
import type { Invoice } from "./types";

/**
 * The rail's list under its summary: e-Factura once ANAF has the invoice,
 * the client, the invoice's details, and where the firm sends from.
 */
export function RailCards({ invoice }: { invoice: Invoice }) {
  const t = useScopedI18n("invoices");
  const live = invoice.status === "issued" || invoice.status === "paid";
  return (
    <>
      {live && <EfacturaDetails invoice={invoice} />}
      <BuyerCard invoice={invoice} />
      <DetailsCard invoice={invoice} />
      {live && (
        <LinkCard title={t("efactura.settings")} href="/settings/billing" />
      )}
    </>
  );
}
