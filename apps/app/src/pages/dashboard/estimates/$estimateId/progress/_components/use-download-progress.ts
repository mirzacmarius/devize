import { toast } from "@devize/ui/sonner";
import { useConvex } from "convex/react";
import { useCallback } from "react";
import type { DocumentsFormat } from "@/components/documents/use-download-documents";
import { useErrorMessage } from "@/components/use-error-message";
import { appErrorOf } from "@/lib/errors";
import { reportError } from "@/lib/report-error";
import { useScopedI18n } from "@/locales/client";
import type { Reception, Statement, Works } from "./types";

/**
 * Makes a Situație de lucrări, with or without its Atașament, into a PDF
 * or an Excel workbook, and a Proces-verbal de recepție into a PDF, in the
 * browser, and downloads it. What makes them (download-progress.ts) and the
 * writers load on the first export.
 */
export function useDownloadProgress(works: Works) {
  const convex = useConvex();
  const t = useScopedI18n("documents");
  const errorMessage = useErrorMessage();

  const fail = useCallback(
    (error: unknown, format: DocumentsFormat) => {
      if (appErrorOf(error)) {
        toast.error(errorMessage(error));
      } else {
        reportError(error);
        toast.error(t(format === "xlsx" ? "failedExcel" : "failed"));
      }
      return false;
    },
    [errorMessage, t],
  );

  const downloadStatement = useCallback(
    async (
      statement: Statement,
      format: DocumentsFormat,
      withAttachment: boolean,
      title: string,
    ): Promise<boolean> => {
      try {
        const progress = await import("./download-progress");
        await progress.downloadStatement(
          convex,
          works,
          statement,
          format,
          withAttachment,
          title,
        );
        return true;
      } catch (error) {
        return fail(error, format);
      }
    },
    [convex, fail, works],
  );

  const downloadReception = useCallback(
    async (
      reception: Reception,
      // The approved works without VAT, and the PV at the end of the works
      // a final one follows.
      value: number,
      completion: { number?: string; date: string } | null,
      title: string,
    ): Promise<boolean> => {
      try {
        const progress = await import("./download-progress");
        await progress.downloadReception(
          convex,
          works,
          reception,
          value,
          completion,
          title,
        );
        return true;
      } catch (error) {
        return fail(error, "pdf");
      }
    },
    [convex, fail, works],
  );

  return { downloadStatement, downloadReception };
}
