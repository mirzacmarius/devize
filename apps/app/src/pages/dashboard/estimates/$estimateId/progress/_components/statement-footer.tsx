import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import { Icons } from "@devize/ui/icons";
import { Switch } from "@devize/ui/switch";
import { Textarea } from "@devize/ui/textarea";
import { cn } from "@devize/ui/utils";
import { useMutation } from "convex/react";
import { useState } from "react";
import type { DocumentsFormat } from "@/components/documents/use-download-documents";
import { useRun } from "@/components/use-run";
import { formatMoney, formatPercent } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import type { Statement } from "./types";

/**
 * What a Situație says under its Articole: its notes, its Recapitulație, and
 * the buttons that download it, with or without the Atașament.
 */
export function StatementFooter({
  statement,
  downloading,
  onDownload,
  withAttachment,
  onWithAttachment,
}: {
  statement: Statement;
  /** The format being downloaded, if one is. */
  downloading: DocumentsFormat | undefined;
  onDownload: (format: DocumentsFormat) => void;
  withAttachment: boolean;
  onWithAttachment: (withAttachment: boolean) => void;
}) {
  const t = useScopedI18n("progress.statement");
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Notes statement={statement} />
        <Recap statement={statement} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {(["pdf", "xlsx"] as const).map((format) => (
          <Button
            key={format}
            type="button"
            variant="outline"
            size="sm"
            aria-label={t(`downloadLabel.${format}`)}
            disabled={downloading !== undefined}
            onClick={() => onDownload(format)}
          >
            {downloading === format && (
              <Icons.Loader className="animate-spin" aria-hidden />
            )}
            {t(`download.${format}`)}
          </Button>
        ))}
        <div className="flex items-center gap-2">
          <Switch
            id="statement-attachment"
            checked={withAttachment}
            onCheckedChange={onWithAttachment}
          />
          <label
            htmlFor="statement-attachment"
            className="text-meta text-ink-2"
          >
            {t("withAttachment")}
          </label>
        </div>
      </div>
    </>
  );
}

/** The period's totals with the Deviz's Cote, and what is kept back. */
function Recap({ statement }: { statement: Statement }) {
  const t = useScopedI18n("progress.statement.recap");
  const locale = useCurrentLocale();
  const { period, markups, retention } = statement;
  const lines = [
    { label: t("subtotal"), value: period.subtotal, strong: true },
    {
      label: t("vat", { percent: formatPercent(markups.vat, locale) }),
      value: period.vat,
    },
    { label: t("total"), value: period.total, strong: true },
    ...(retention > 0
      ? [
          {
            label: t("retention", {
              percent: formatPercent(statement.guarantee?.percent ?? 0, locale),
            }),
            value: -retention,
          },
          {
            label: t("net"),
            value: Math.round((period.total - retention) * 100) / 100,
            strong: true,
          },
        ]
      : []),
  ];
  return (
    <div className="grid content-start gap-2">
      <span className="text-caption text-ink-3">{t("title")}</span>
      <dl className="m-0 grid gap-1.5">
        {lines.map((line) => (
          <div
            key={line.label}
            className="flex items-baseline justify-between gap-3"
          >
            <dt
              className={cn(
                "text-body",
                line.strong ? "text-ink" : "text-ink-2",
              )}
            >
              {line.label}
            </dt>
            <dd
              className={cn(
                "m-0 text-body tabular-nums",
                line.strong ? "font-medium text-ink" : "text-ink-2",
              )}
            >
              {formatMoney(line.value, locale)} lei
            </dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-meta text-ink-3">
        {t("cumulative", {
          amount: formatMoney(statement.cumulative.subtotal, locale),
          percent: formatPercent(statement.percent, locale),
        })}
      </p>
    </div>
  );
}

/** The notes printed under the statement, changed in place while a draft. */
function Notes({ statement }: { statement: Statement }) {
  const t = useScopedI18n("progress.statement");
  const run = useRun();
  const update = useMutation(api.progress.statements.update);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const notes = statement.notes ?? "";

  if (!statement.editable) {
    return (
      <div className="grid content-start gap-2">
        <span className="text-caption text-ink-3">{t("notes")}</span>
        <p className="m-0 whitespace-pre-line text-body text-ink-2">
          {notes || "–"}
        </p>
      </div>
    );
  }

  const save = async () => {
    if (draft === null) {
      return;
    }
    setSaving(true);
    const result = await run(
      () => update({ statementId: statement._id, notes: draft.trim() }),
      t("notesSaved"),
    );
    setSaving(false);
    if (result.ok) {
      setDraft(null);
    }
  };

  return (
    <div className="grid content-start gap-2">
      <label
        htmlFor="statement-notes-inline"
        className="text-caption text-ink-3"
      >
        {t("notes")}
      </label>
      <Textarea
        id="statement-notes-inline"
        value={draft ?? notes}
        onChange={(event) => setDraft(event.target.value)}
        rows={3}
        maxLength={2000}
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-meta text-ink-3">{t("notesHint")}</span>
        {draft !== null && draft.trim() !== notes && (
          <Button type="button" size="sm" disabled={saving} onClick={save}>
            {t("notesSave")}
          </Button>
        )}
      </div>
    </div>
  );
}
