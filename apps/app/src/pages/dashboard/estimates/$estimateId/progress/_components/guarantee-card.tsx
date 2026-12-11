import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@devize/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@devize/ui/dropdown-menu";
import { Icons } from "@devize/ui/icons";
import { useMutation, useQuery } from "convex/react";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useRun } from "@/components/use-run";
import { formatCalendarDate, formatMoney, formatPercent } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { GuaranteeDialog, ReleaseDialog } from "./lazy-dialogs";

/**
 * The Garanție de bună execuție: its share of the contract, how it is
 * held, what each reception frees and by when, and what came back.
 */
export function GuaranteeCard({ estimateId }: { estimateId: Id<"estimates"> }) {
  const t = useScopedI18n("progress.guarantee");
  const tStages = useScopedI18n("progress.stages");
  const tc = useScopedI18n("common");
  const locale = useCurrentLocale();
  const run = useRun();
  const guarantee = useQuery(api.progress.guarantees.forEstimate, {
    estimateId,
  });
  const removeRelease = useMutation(api.progress.guarantees.removeRelease);
  const remove = useMutation(api.progress.guarantees.remove);
  const [dialog, setDialog] = useState<"set" | "release" | "remove" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  if (guarantee === undefined) {
    return null;
  }
  const current = guarantee.guarantee;
  const lei = (value: number) => `${formatMoney(value, locale)} lei`;

  const dropRelease = async (index: number) => {
    setBusy(true);
    await run(() => removeRelease({ estimateId, index }), t("releaseRemoved"));
    setBusy(false);
  };

  const dropGuarantee = async () => {
    setBusy(true);
    const result = await run(() => remove({ estimateId }), t("removed"));
    setBusy(false);
    if (result.ok) {
      setDialog(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        {current && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tc("actions")}
              >
                <Icons.More aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              <DropdownMenuItem
                {...GuaranteeDialog.intent}
                onSelect={() => setDialog("set")}
              >
                {t("edit")}
              </DropdownMenuItem>
              <DropdownMenuItem
                {...ReleaseDialog.intent}
                onSelect={() => setDialog("release")}
              >
                {t("release")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-danger focus:text-danger"
                onSelect={() => setDialog("remove")}
              >
                {t("remove")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </CardHeader>
      <CardContent>
        {current ? (
          <>
            <div className="grid gap-0.5">
              <span className="text-body text-ink">
                {t("percentOf", {
                  percent: formatPercent(current.percent, locale),
                })}
              </span>
              <span className="text-meta text-ink-2">
                {t(`methods.${current.method}`)}
                {current.method === "instrument" && current.instrument
                  ? ` · ${t("instrument", {
                      issuer: current.instrument.issuer,
                      reference: current.instrument.reference,
                    })}${
                      current.instrument.validUntil
                        ? ` · ${t("validUntil", {
                            date: formatCalendarDate(
                              current.instrument.validUntil,
                              locale,
                            ),
                          })}`
                        : ""
                    }`
                  : ""}
              </span>
            </div>
            <dl className="m-0 grid gap-1.5">
              <Line label={t("total")} value={lei(guarantee.total)} />
              {current.method === "retention" && (
                <>
                  <Line label={t("withheld")} value={lei(guarantee.withheld)} />
                  <Line
                    label={t("remainingToWithhold")}
                    value={lei(guarantee.remainingToWithhold)}
                  />
                </>
              )}
            </dl>
            <ul className="m-0 grid list-none gap-2 p-0">
              {(["completion", "final"] as const).map((stage) => {
                const info = guarantee.stages[stage];
                return (
                  <li
                    key={stage}
                    className="grid gap-0.5 rounded-md border border-border bg-sunken px-3 py-2"
                  >
                    <span className="text-body text-ink">
                      {t(`stages.${stage}`)}
                    </span>
                    <span className="text-meta tabular-nums text-ink-2">
                      {t("releasedOf", {
                        released: formatMoney(info.released, locale),
                        amount: formatMoney(info.amount, locale),
                      })}
                      {" · "}
                      {info.dueDate
                        ? t("due", {
                            date: formatCalendarDate(info.dueDate, locale),
                          })
                        : t("waiting")}
                    </span>
                  </li>
                );
              })}
            </ul>
            <dl className="m-0 grid gap-1.5">
              <Line
                label={t("outstanding")}
                value={lei(guarantee.outstanding)}
                strong
              />
            </dl>
            {current.releases.length > 0 && (
              <div className="grid gap-1">
                <span className="text-caption text-ink-3">{t("releases")}</span>
                <ul className="m-0 grid list-none gap-1 p-0">
                  {current.releases.map((release, index) => (
                    <li
                      // eslint-disable-next-line react/no-array-index-key -- releases are removed by their place in the list
                      key={index}
                      className="flex items-center justify-between gap-2 text-meta text-ink-2"
                    >
                      <span>
                        {formatCalendarDate(release.date, locale)} ·{" "}
                        {tStages(release.stage)} ·{" "}
                        <span className="tabular-nums text-ink">
                          {lei(release.amount)}
                        </span>
                        {release.note ? ` · ${release.note}` : ""}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-6 shrink-0 text-ink-3 [&_svg]:size-3.5"
                        disabled={busy}
                        aria-label={t("removeRelease", {
                          date: formatCalendarDate(release.date, locale),
                        })}
                        onClick={() => dropRelease(index)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="m-0 text-body text-ink-2">{t("none")}</p>
            {!guarantee.locked && (
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                {...GuaranteeDialog.intent}
                onClick={() => setDialog("set")}
              >
                {t("set")}
              </Button>
            )}
          </>
        )}
        <p className="m-0 text-meta text-ink-3">{t("hint")}</p>
      </CardContent>
      <GuaranteeDialog.Component
        estimateId={estimateId}
        guarantee={guarantee}
        open={dialog === "set"}
        onClose={() => setDialog(null)}
      />
      <ReleaseDialog.Component
        estimateId={estimateId}
        guarantee={guarantee}
        open={dialog === "release"}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === "remove"}
        onClose={() => setDialog(null)}
        title={t("removeTitle")}
        description={t("removeDescription")}
        confirm={t("removeConfirm")}
        destructive
        busy={busy}
        onConfirm={dropGuarantee}
      />
    </Card>
  );
}

function Line({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={strong ? "text-body text-ink" : "text-body text-ink-2"}>
        {label}
      </dt>
      <dd
        className={
          strong
            ? "m-0 text-body font-medium tabular-nums text-ink"
            : "m-0 text-body tabular-nums text-ink"
        }
      >
        {value}
      </dd>
    </div>
  );
}
