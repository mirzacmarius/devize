import { Button } from "@devize/ui/button";
import { Download } from "lucide-react";
import { useState } from "react";
import { useScopedI18n } from "@/locales/client";
import { ValidateXml } from "./checks-card";
import type { Invoice } from "./types";
import { useDownloadInvoice } from "./use-download-invoice";

/**
 * "Descarcă XML", to upload in SPV by hand, beside ANAF's validator. The
 * first thing to do while the firm sends no other way.
 */
export function XmlButton({
  invoice,
  primary,
}: {
  invoice: Invoice;
  primary: boolean;
}) {
  const t = useScopedI18n("invoices.efactura");
  const download = useDownloadInvoice();
  const [busy, setBusy] = useState(false);
  return (
    <ValidateXml invoice={invoice}>
      <Button
        type="button"
        variant={primary ? "default" : "outline"}
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await download.xml(invoice._id);
          setBusy(false);
        }}
      >
        <Download aria-hidden />
        {t("download")}
      </Button>
    </ValidateXml>
  );
}
