import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { toast } from "@devize/ui/sonner";
import { useConvex } from "convex/react";
import { Download } from "lucide-react";
import { type ComponentProps, useCallback, useState } from "react";
import { intentProps } from "@/components/on-intent";
import { useErrorMessage } from "@/components/use-error-message";
import { formatCount } from "@/lib/format";
import { reportError } from "@/lib/report-error";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import type { Progress } from "./invoice-archive-download";

// What the download needs (the invoices' PDFs, the register, the .zip) loads
// when someone reaches for the button (byte budgets, ADR 0063).
const loadDownload = () => import("./invoice-archive-download");
const intent = intentProps(loadDownload);

/**
 * Downloads a firm's numbered invoices as one .zip
 * (invoice-archive-download.ts), and says how far it got.
 */
export function useInvoiceArchive() {
  const convex = useConvex();
  const t = useScopedI18n("invoices.archive");
  const errorMessage = useErrorMessage();
  const [progress, setProgress] = useState<Progress | null>(null);

  const download = useCallback(
    async (
      organizationId: Id<"organizations">,
      firmName: string,
    ): Promise<boolean> => {
      setProgress({ stage: "reading", done: 0 });
      try {
        const { downloadInvoiceArchive } = await loadDownload();
        return await downloadInvoiceArchive({
          convex,
          organizationId,
          firmName,
          texts: {
            empty: t("empty"),
            failed: t("failed"),
            done: (count) => t("done", { count }),
            error: errorMessage,
          },
          onProgress: setProgress,
        });
      } catch (error) {
        // The download's own code didn't load.
        reportError(error);
        toast.error(t("failed"));
        return false;
      } finally {
        setProgress(null);
      }
    },
    [convex, errorMessage, t],
  );

  return { download, progress };
}

/** "Descarcă arhiva facturilor", which says how far it got while it works. */
export function InvoiceArchiveButton({
  organizationId,
  firmName,
  ...props
}: {
  organizationId: Id<"organizations">;
  firmName: string;
} & Omit<ComponentProps<typeof Button>, "onClick" | "children">) {
  const t = useScopedI18n("invoices.archive");
  const locale = useCurrentLocale();
  const { download, progress } = useInvoiceArchive();
  const label =
    progress === null
      ? t("button")
      : progress.stage === "reading"
        ? t("reading", { count: formatCount(progress.done, locale) })
        : t("drawing", {
            done: formatCount(progress.done, locale),
            total: formatCount(progress.total, locale),
          });
  return (
    <Button
      type="button"
      variant="outline"
      {...intent}
      {...props}
      disabled={props.disabled || progress !== null}
      aria-live="polite"
      onClick={() => {
        void download(organizationId, firmName);
      }}
    >
      <Download aria-hidden />
      {label}
    </Button>
  );
}
