import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { toast } from "@devize/ui/sonner";
import type { ConvexReactClient } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  fontFile,
  saveFile,
} from "@/components/documents/use-download-documents";
import { appErrorOf } from "@/lib/errors";
import { todayInput } from "@/lib/format";
import { reportError } from "@/lib/report-error";

type ArchivedInvoice = FunctionReturnType<
  typeof api.invoices.archive.page
>["page"][number];

export type Progress =
  | { stage: "reading"; done: number }
  | { stage: "drawing"; done: number; total: number };

/** The sentences the download shows, from the button's own texts. */
export type ArchiveTexts = {
  empty: string;
  failed: string;
  done: (count: number) => string;
  error: (error: unknown) => string;
};

/** The firm's name as a file name keeps it: "Ana-Construct-SRL". */
function fileSafe(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "firma"
  );
}

/**
 * Downloads a firm's numbered invoices as one .zip: each invoice's PDF and
 * e-Factura XML in a folder for the year it was issued, and the register of
 * all of them as an Excel workbook. The browser draws the PDFs, as for one
 * invoice; the libraries load on the first download.
 */
export async function downloadInvoiceArchive({
  convex,
  organizationId,
  firmName,
  texts,
  onProgress,
}: {
  convex: ConvexReactClient;
  organizationId: Id<"organizations">;
  firmName: string;
  texts: ArchiveTexts;
  onProgress: (progress: Progress) => void;
}): Promise<boolean> {
  onProgress({ stage: "reading", done: 0 });
  try {
    const invoices: ArchivedInvoice[] = [];
    let cursor: string | null = null;
    do {
      const result: FunctionReturnType<typeof api.invoices.archive.page> =
        await convex.query(api.invoices.archive.page, {
          organizationId,
          paginationOpts: { numItems: 10, cursor },
        });
      invoices.push(...result.page);
      onProgress({ stage: "reading", done: invoices.length });
      cursor = result.isDone ? null : result.continueCursor;
    } while (cursor !== null);
    if (invoices.length === 0) {
      toast.info(texts.empty);
      return false;
    }

    const [forms, pdfLib, xlsx, zip, regular, bold] = await Promise.all([
      import("@devize/forms/invoice"),
      import("@devize/forms/pdf"),
      import("@devize/forms/xlsx"),
      import("@devize/forms/zip"),
      fontFile("/fonts/Geist-Regular.ttf"),
      fontFile("/fonts/Geist-SemiBold.ttf"),
    ]);
    const today = todayInput();
    const files: Record<string, Uint8Array> = {};
    const encoder = new TextEncoder();
    for (const [index, invoice] of invoices.entries()) {
      onProgress({
        stage: "drawing",
        done: index,
        total: invoices.length,
      });
      const name = `Factura-${invoice.code ?? invoice._id}`;
      const folder = invoice.issueDate.slice(0, 4);
      files[`${folder}/${name}.pdf`] = await pdfLib.renderPdf(
        [forms.invoiceDocument(invoice)],
        {
          fonts: { regular, bold },
          title: name.replace("-", " "),
          author: invoice.seller.name,
        },
      );
      if (invoice.xml) {
        files[`${folder}/${name}.xml`] = encoder.encode(invoice.xml);
      }
    }
    files["Registrul facturilor.xlsx"] = xlsx.renderXlsx(
      [forms.invoiceRegister(invoices, firmName, today)],
      { title: "Registrul facturilor", author: firmName },
    );
    saveFile(
      zip.zipFiles(files),
      `Facturi-${fileSafe(firmName)}-${today}.zip`,
      "application/zip",
    );
    toast.success(texts.done(invoices.length));
    return true;
  } catch (error) {
    if (appErrorOf(error)) {
      toast.error(texts.error(error));
    } else {
      reportError(error);
      toast.error(texts.failed);
    }
    return false;
  }
}
