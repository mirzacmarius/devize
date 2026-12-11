import { api } from "@devize/backend/convex/_generated/api";
import type { Doc } from "@devize/backend/convex/_generated/dataModel";
import { belowLaborFloor, laborFloor } from "@devize/backend/convex/lib/labor";
import { Button } from "@devize/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@devize/ui/card";
import { PageHeader } from "@devize/ui/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@devize/ui/table";
import { cn } from "@devize/ui/utils";
import { useMutation, useQuery } from "convex/react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Fragment, useState } from "react";
import { useFirm } from "@/components/firm-provider";
import { onIntentDialog, useIdlePreload } from "@/components/on-intent";
import { useRun } from "@/components/use-run";
import { WarningNote } from "@/components/warning-note";
import { formatAmount, formatMoney, formatUnit } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { MarkupsCard } from "./markups-card";

// Opens from the page's button and from each rate's pencil.
const RateDialog = onIntentDialog(() =>
  import("./rate-dialog").then((module) => module.RateDialog),
);

export type Rate = Doc<"companyRates">;
const kinds = ["labor", "equipment", "transport"] as const;

export function RatesPage() {
  const t = useScopedI18n("rates");
  const tc = useScopedI18n("common");
  const locale = useCurrentLocale();
  const { firm } = useFirm();
  const rates = useQuery(api.accounts.rates.list, { organizationId: firm._id });
  const remove = useMutation(api.accounts.rates.remove);
  const run = useRun();
  const canEdit = firm.role !== "member";
  const [dialog, setDialog] = useState<{ open: boolean; rate: Rate | null }>({
    open: false,
    rate: null,
  });
  useIdlePreload(RateDialog.preload);

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          canEdit && (
            <Button
              {...RateDialog.intent}
              onClick={() => setDialog({ open: true, rate: null })}
            >
              <Plus aria-hidden />
              {t("new")}
            </Button>
          )
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_theme(spacing.rail)] xl:gap-x-8">
        <Card>
          <CardHeader className="grid justify-stretch gap-1">
            <CardTitle>{t("ratesTitle")}</CardTitle>
            <CardDescription>{t("ratesDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Table stack>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columns.rate")}</TableHead>
                  <TableHead>{t("columns.unit")}</TableHead>
                  <TableHead className="text-right">
                    {t("columns.price")}
                  </TableHead>
                  {canEdit && (
                    <TableHead className="w-20">
                      <span className="sr-only">{tc("actions")}</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {kinds.map((kind) => {
                  const ofKind = (rates ?? [])
                    .filter((rate) => rate.kind === kind)
                    .sort(
                      (a, b) =>
                        Number(a.resourceId !== undefined) -
                          Number(b.resourceId !== undefined) ||
                        a.name.localeCompare(b.name, locale),
                    );
                  return (
                    <Fragment key={kind}>
                      <TableRow
                        className={cn(
                          "border-0 hover:bg-transparent",
                          kind === "labor" && "max-md:pb-0",
                        )}
                      >
                        <TableCell
                          colSpan={canEdit ? 4 : 3}
                          data-stack="wide"
                          className="h-auto pb-1 pt-5 text-body font-medium text-ink"
                        >
                          {t(`kinds.${kind}`)}
                        </TableCell>
                      </TableRow>
                      {kind === "labor" && (
                        <TableRow className="hover:bg-transparent max-md:pt-1">
                          <TableCell
                            colSpan={canEdit ? 4 : 3}
                            data-stack="wide"
                            className="h-auto pb-2 pt-0 text-meta text-ink-3"
                          >
                            {t("laborFloor", {
                              monthly: formatAmount(
                                laborFloor.monthlyGross,
                                locale,
                              ),
                              floor: formatMoney(laborFloor.hourly, locale),
                            })}
                          </TableCell>
                        </TableRow>
                      )}
                      {rates !== undefined && ofKind.length === 0 && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell
                            colSpan={canEdit ? 4 : 3}
                            data-stack="wide"
                            className="text-ink-3"
                          >
                            {t("noRates")}
                          </TableCell>
                        </TableRow>
                      )}
                      {ofKind.map((rate) => (
                        <TableRow key={rate._id}>
                          <TableCell data-stack="wide">
                            <div className="grid gap-0.5">
                              <span className="text-body text-ink">
                                {rate.name}
                              </span>
                              <span className="text-meta text-ink-3">
                                {rate.resourceId
                                  ? t("forResource")
                                  : t("forAll", {
                                      unit: formatUnit(rate.unit, locale),
                                    })}
                              </span>
                              {belowLaborFloor({
                                kind: rate.kind,
                                unit: rate.unit,
                                unitPrice: rate.price,
                              }) && (
                                <WarningNote>
                                  {t("belowFloor", {
                                    floor: formatMoney(
                                      laborFloor.hourly,
                                      locale,
                                    ),
                                  })}
                                </WarningNote>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="hidden md:table-cell">
                            {formatUnit(rate.unit, locale)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums max-md:text-left">
                            {formatMoney(rate.price, locale)}
                            <span className="ml-1 text-meta text-ink-3 md:hidden">
                              lei/{formatUnit(rate.unit, locale)}
                            </span>
                          </TableCell>
                          {canEdit && (
                            <TableCell>
                              <div className="flex justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={t("edit", { name: rate.name })}
                                  {...RateDialog.intent}
                                  onClick={() =>
                                    setDialog({ open: true, rate })
                                  }
                                >
                                  <Pencil aria-hidden />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={t("remove", { name: rate.name })}
                                  onClick={() =>
                                    run(
                                      () => remove({ rateId: rate._id }),
                                      t("removed"),
                                    )
                                  }
                                >
                                  <Trash2 aria-hidden />
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <MarkupsCard canEdit={canEdit} />
      </div>
      <RateDialog.Component
        open={dialog.open}
        rate={dialog.rate}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
      />
    </>
  );
}
