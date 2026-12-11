import type { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import { Icons } from "@devize/ui/icons";
import type { useQuery } from "convex/react";
import { Download } from "lucide-react";
import { useState } from "react";
import {
  type DocumentsFormat,
  useDownloadDocuments,
} from "@/components/documents/use-download-documents";
import { useScopedI18n } from "@/locales/client";

/** Downloads the Anexă · Antemăsurătoare as a PDF or an Excel workbook. */
export function AppendixButtons({
  estimate,
}: {
  estimate: NonNullable<
    ReturnType<typeof useQuery<typeof api.estimates.estimates.get>>
  >;
}) {
  const t = useScopedI18n("takeoff");
  const tDocuments = useScopedI18n("documents");
  const download = useDownloadDocuments(estimate);
  const [downloading, setDownloading] = useState<DocumentsFormat>();
  const save = async (format: DocumentsFormat) => {
    setDownloading(format);
    await download(
      ["AM"],
      { withValues: true },
      tDocuments("appendix.title"),
      format,
    );
    setDownloading(undefined);
  };
  return (
    <>
      {(["pdf", "xlsx"] as const).map((format) => (
        <Button
          key={format}
          variant="outline"
          disabled={downloading !== undefined}
          onClick={() => void save(format)}
        >
          {downloading === format ? (
            <Icons.Loader className="animate-spin" aria-hidden />
          ) : (
            <Download aria-hidden />
          )}
          {t(`download.${format}`)}
        </Button>
      ))}
    </>
  );
}
