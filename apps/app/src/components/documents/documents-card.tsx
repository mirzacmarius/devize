import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import { Icons } from "@devize/ui/icons";
import { useQuery } from "convex/react";
import { type ReactNode, useState } from "react";
import { FoldCard } from "@/components/fold-card";
import { onIntentDialog } from "@/components/on-intent";
import { useScopedI18n } from "@/locales/client";
import type { Estimate } from "./export-data";
import {
  type DocumentsFormat,
  useDownloadDocuments,
} from "./use-download-documents";

// The official forms and the authority's list load as they're about to open.
const FormsSheet = onIntentDialog(() =>
  import("./forms-sheet").then((module) => module.FormsSheet),
);
const TenderListSheet = onIntentDialog(() =>
  import("./tender-list-sheet").then((module) => module.TenderListSheet),
);

/**
 * A Deviz as documents: the PDF or the Excel for its client, a tender's
 * official forms and the authority's own list filled in.
 */
export function DocumentsCard({ estimate }: { estimate: Estimate }) {
  const t = useScopedI18n("documents");
  const download = useDownloadDocuments(estimate);
  // The client's Deviz or its Antemăsurătoare being made, as a PDF or in Excel.
  const [downloading, setDownloading] =
    useState<`${"DEVIZ" | "AM"}:${DocumentsFormat}`>();
  const takeoff = useQuery(api.takeoffs.page.summary, {
    estimateId: estimate._id,
  });
  const measured =
    takeoff !== undefined && (takeoff.rooms > 0 || takeoff.takeoffs > 0);
  const [formsOpen, setFormsOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const empty = estimate.lineItems.length === 0;
  // Positions imported from a tender's lists, which the authority wants
  // back priced in its own file.
  const tender = estimate.lineItems.some((item) => item.tenderRef);

  const downloadDeviz = async (format: DocumentsFormat) => {
    setDownloading(`DEVIZ:${format}`);
    await download(["DEVIZ"], { withValues: true }, estimate.title, format);
    setDownloading(undefined);
  };
  const downloadAppendix = async (format: DocumentsFormat) => {
    setDownloading(`AM:${format}`);
    await download(["AM"], { withValues: true }, t("appendix.title"), format);
    setDownloading(undefined);
  };

  return (
    <FoldCard id="documents" title={t("title")}>
      <ul className="m-0 grid list-none p-0">
        <DocumentRow
          icon={<Icons.Deviz aria-hidden />}
          title={t("deviz.title")}
          hint={t("deviz.hint")}
        >
          <div className="flex shrink-0 gap-2">
            {(["pdf", "xlsx"] as const).map((format) => (
              <Button
                key={format}
                type="button"
                variant="outline"
                size="sm"
                aria-label={t(`deviz.download.${format}`)}
                disabled={empty || downloading !== undefined}
                onClick={() => downloadDeviz(format)}
              >
                {downloading === `DEVIZ:${format}` && (
                  <Icons.Loader className="animate-spin" aria-hidden />
                )}
                {t(`deviz.formats.${format}`)}
              </Button>
            ))}
          </div>
        </DocumentRow>
        {measured && (
          <DocumentRow
            icon={<Icons.Survey aria-hidden />}
            title={t("appendix.title")}
            hint={t("appendix.hint")}
          >
            <div className="flex shrink-0 gap-2">
              {(["pdf", "xlsx"] as const).map((format) => (
                <Button
                  key={format}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={t(`appendix.download.${format}`)}
                  disabled={downloading !== undefined}
                  onClick={() => downloadAppendix(format)}
                >
                  {downloading === `AM:${format}` && (
                    <Icons.Loader className="animate-spin" aria-hidden />
                  )}
                  {t(`deviz.formats.${format}`)}
                </Button>
              ))}
            </div>
          </DocumentRow>
        )}
        <DocumentRow
          icon={<Icons.OfficialForms aria-hidden />}
          title={t("forms.title")}
          hint={t("forms.hint")}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={empty}
            {...FormsSheet.intent}
            onClick={() => setFormsOpen(true)}
          >
            {t("forms.open")}
          </Button>
        </DocumentRow>
        {tender && (
          <DocumentRow
            icon={<Icons.Spreadsheet aria-hidden />}
            title={t("list.title")}
            hint={t("list.hint")}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              {...TenderListSheet.intent}
              onClick={() => setListOpen(true)}
            >
              {t("list.open")}
            </Button>
          </DocumentRow>
        )}
      </ul>
      {empty && <p className="m-0 pt-1 text-meta text-ink-3">{t("empty")}</p>}
      <FormsSheet.Component
        estimate={estimate}
        open={formsOpen}
        onClose={() => setFormsOpen(false)}
      />
      {tender && (
        <TenderListSheet.Component
          estimate={estimate}
          open={listOpen}
          onClose={() => setListOpen(false)}
        />
      )}
    </FoldCard>
  );
}

function DocumentRow({
  icon,
  title,
  hint,
  children,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center justify-between gap-3 border-b border-border py-3 last:border-b-0">
      <div className="flex min-w-0 gap-2.5">
        <span className="mt-0.5 shrink-0 text-ink-3 [&_svg]:size-4">
          {icon}
        </span>
        <div className="grid min-w-0 gap-0.5">
          <span className="text-body font-medium text-ink">{title}</span>
          <span className="text-meta text-ink-3">{hint}</span>
        </div>
      </div>
      {children}
    </li>
  );
}
