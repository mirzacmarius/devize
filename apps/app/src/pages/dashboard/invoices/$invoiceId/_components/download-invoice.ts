import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import type { ConvexReactClient } from "convex/react";
import {
  fontFile,
  saveFile,
  savePdf,
} from "@/components/documents/use-download-documents";
import type { Invoice } from "./types";

/** Makes an invoice's PDF in the browser and downloads it. */
export async function downloadInvoicePdf(invoice: Invoice, issuer?: string) {
  const [forms, pdfLib, regular, bold] = await Promise.all([
    import("@devize/forms/invoice"),
    import("@devize/forms/pdf"),
    fontFile("/fonts/Geist-Regular.ttf"),
    fontFile("/fonts/Geist-SemiBold.ttf"),
  ]);
  const document = forms.invoiceDocument({ ...invoice, issuer });
  const name = invoice.code ?? "ciorna";
  const bytes = await pdfLib.renderPdf([document], {
    fonts: { regular, bold },
    title: `Factura ${name}`,
    author: invoice.seller.name,
  });
  savePdf(bytes, `Factura-${name}.pdf`);
}

/** Fetches an invoice's e-Factura XML and downloads it. */
export async function downloadInvoiceXml(
  convex: ConvexReactClient,
  invoiceId: Id<"invoices">,
) {
  const file = await convex.query(api.invoices.xml.forInvoice, { invoiceId });
  saveFile(
    new TextEncoder().encode(file.xml),
    file.fileName,
    "application/xml",
  );
}
