import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { toast } from "@devize/ui/sonner";
import { useConvex } from "convex/react";
import { useCallback } from "react";
import { useErrorMessage } from "@/components/use-error-message";
import { appErrorOf } from "@/lib/errors";
import { reportError } from "@/lib/report-error";
import { useScopedI18n } from "@/locales/client";
import type { Invoice } from "./types";

/**
 * Makes an invoice's PDF in the browser, or fetches its e-Factura XML, and
 * downloads it. What makes them (download-invoice.ts), the PDF library and
 * the fonts load on the first download (byte budgets, ADR 0063).
 */
export function useDownloadInvoice() {
  const convex = useConvex();
  const t = useScopedI18n("invoices.page");
  const errorMessage = useErrorMessage();

  const fail = useCallback(
    (error: unknown) => {
      if (appErrorOf(error)) {
        toast.error(errorMessage(error));
      } else {
        reportError(error);
        toast.error(t("downloadFailed"));
      }
    },
    [errorMessage, t],
  );

  const pdf = useCallback(
    async (invoice: Invoice, issuer?: string): Promise<boolean> => {
      try {
        const { downloadInvoicePdf } = await import("./download-invoice");
        await downloadInvoicePdf(invoice, issuer);
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    [fail],
  );

  const xml = useCallback(
    async (invoiceId: Id<"invoices">): Promise<boolean> => {
      try {
        const { downloadInvoiceXml } = await import("./download-invoice");
        await downloadInvoiceXml(convex, invoiceId);
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    [convex, fail],
  );

  return { pdf, xml };
}
