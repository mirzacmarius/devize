import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import { Input } from "@devize/ui/input";
import { MeterBar } from "@devize/ui/meter";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { type FormEvent, useId, useState } from "react";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import {
  ErrorText,
  Field,
  Panel,
  Pill,
  useFormat,
  useRun,
} from "../../_components/ui";
import { DiscoverySection, JournalSection, RankedSection } from "./agent-lists";

type Settings = FunctionReturnType<
  typeof api.producerAgent.settings.get
>["settings"];

const sections = ["limits", "ranked", "journal", "discovery"] as const;
type Section = (typeof sections)[number];

const limitFields = [
  { key: "monthlyBudgetUsd", max: 1000, step: 0.01 },
  { key: "discoveriesPerWeek", max: 14, step: 1 },
  { key: "researchPerDay", max: 20, step: 1 },
  { key: "dossiersPerDay", max: 20, step: 1 },
] as const satisfies readonly {
  key: keyof Omit<Settings, "enabled">;
  max: number;
  step: number;
}[];

/**
 * The Agentul de producători on Admin → Producători (ADR 0058): whether it
 * works and what it spent this month, the funnel from found to published
 * norms, and, when opened, its limits, the order it works in, its journal
 * and a search by category. The page loads it after the list.
 */
export function AgentPanel() {
  const t = useScopedI18n("admin.manufacturers.agent");
  const format = useFormat();
  const locale = useCurrentLocale();
  const [now] = useState(() => Date.now());
  const state = useQuery(api.producerAgent.settings.get, { now });
  const funnel = useQuery(api.producerAgent.funnel.summary, { now });
  const update = useMutation(api.producerAgent.settings.update);
  const { run, error, pending } = useRun();
  const [open, setOpen] = useState<Section | null>(null);

  if (!state) {
    return null;
  }
  const { settings } = state;
  const budget = settings.monthlyBudgetUsd;
  const percent = budget > 0 ? Math.round((state.spentUsd / budget) * 100) : 0;
  // The month the server counts in, YYYY-MM, by its name: "decembrie 2026".
  const [year = 0, month = 1] = state.month.split("-").map(Number);
  const monthName = new Intl.DateTimeFormat(
    locale === "ro" ? "ro-RO" : "en-GB",
    { month: "long", year: "numeric", timeZone: "UTC" },
  ).format(Date.UTC(year, month - 1, 15));

  return (
    <Panel
      title={t("title")}
      description={t("description")}
      actions={
        <>
          <Pill tone={settings.enabled ? "success" : "neutral"}>
            {settings.enabled ? t("on") : t("off")}
          </Pill>
          <Button
            size="sm"
            variant={settings.enabled ? "outline" : "default"}
            disabled={pending}
            onClick={() => run(() => update({ enabled: !settings.enabled }))}
          >
            {settings.enabled ? t("turnOff") : t("turnOn")}
          </Button>
        </>
      }
    >
      <ErrorText error={error} />
      <div className="flex max-w-xl flex-col gap-2">
        <p className="m-0 text-body text-ink-2">
          {t("spent", {
            month: monthName,
            spent: format.usd(state.spentUsd),
            budget: format.usd(budget),
          })}
        </p>
        <MeterBar
          value={percent}
          tone={
            percent >= 100 ? "danger" : percent >= 80 ? "warning" : "action"
          }
          label={t("spentLabel", { percent })}
        />
        {!state.hasApiKey && (
          <p className="m-0 text-body text-danger">{t("missingKey")}</p>
        )}
        {!settings.enabled && !state.saved && (
          <p className="m-0 text-body text-ink-3">{t("onBehalf")}</p>
        )}
      </div>

      {funnel && <Funnel funnel={funnel} />}
      {funnel && <Weeks weeks={funnel.weeks} />}

      <div className="flex flex-wrap gap-2">
        {sections.map((section) => (
          <Button
            key={section}
            size="sm"
            variant={open === section ? "secondary" : "outline"}
            aria-expanded={open === section}
            onClick={() => setOpen(open === section ? null : section)}
          >
            {section === "limits"
              ? t("sections.limits")
              : section === "ranked"
                ? t("sections.ranked")
                : section === "journal"
                  ? t("sections.journal")
                  : t("sections.discovery")}
          </Button>
        ))}
      </div>
      {open === "limits" && (
        <LimitsForm settings={settings} saved={state.saved} />
      )}
      {open === "ranked" && <RankedSection />}
      {open === "journal" && <JournalSection />}
      {open === "discovery" && <DiscoverySection />}
    </Panel>
  );
}

type FunnelData = FunctionReturnType<typeof api.producerAgent.funnel.summary>;

/** From found to published norms, and how each email did. */
function Funnel({ funnel }: { funnel: FunnelData }) {
  const t = useScopedI18n("admin.manufacturers.agent.funnel");
  const tEmails = useScopedI18n("admin.manufacturers.agent.emails");
  const stages = [
    { key: "found", value: funnel.found },
    { key: "researched", value: funnel.researched },
    { key: "contacted", value: funnel.contacted },
    { key: "replied", value: funnel.replied },
    { key: "claimed", value: funnel.claimed },
    { key: "published", value: funnel.published },
  ] as const;

  return (
    <div className="flex flex-col gap-3">
      <h3 className="m-0 font-medium text-body text-ink">{t("title")}</h3>
      <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        {stages.map((stage) => (
          <div key={stage.key} className="flex flex-col gap-0.5">
            <dt className="text-meta text-ink-3">
              {stage.key === "found"
                ? t("found")
                : stage.key === "researched"
                  ? t("researched")
                  : stage.key === "contacted"
                    ? t("contacted")
                    : stage.key === "replied"
                      ? t("replied")
                      : stage.key === "claimed"
                        ? t("claimed")
                        : t("published")}
            </dt>
            <dd className="m-0 text-title-card tabular-nums text-ink">
              {stage.value}
            </dd>
            {stage.key === "found" && funnel.byAgent > 0 && (
              <dd className="m-0 text-meta text-ink-3">
                {t("byAgent", { count: funnel.byAgent })}
              </dd>
            )}
          </div>
        ))}
      </dl>
      {funnel.partial && (
        <p className="m-0 text-meta text-ink-3">{t("partial")}</p>
      )}

      {funnel.emails.length === 0 ? (
        <p className="m-0 text-body text-ink-3">{tEmails("none")}</p>
      ) : (
        <table className="w-full max-w-xl border-collapse text-body">
          <caption className="pb-1 text-left font-medium text-ink">
            {tEmails("title")}
          </caption>
          <thead>
            <tr className="text-left text-meta text-ink-3">
              <th className="py-1 pr-3 font-normal">{tEmails("email")}</th>
              <th className="py-1 pr-3 text-right font-normal">
                {tEmails("sent")}
              </th>
              <th className="py-1 pr-3 text-right font-normal">
                {tEmails("replied")}
              </th>
              <th className="py-1 text-right font-normal">{tEmails("rate")}</th>
            </tr>
          </thead>
          <tbody>
            {funnel.emails.map((row) => (
              <tr
                key={`${row.step}-${row.variant ?? ""}`}
                className="border-card-border border-t"
              >
                <td className="py-1.5 pr-3 text-ink-2">
                  {row.step === "followup_1"
                    ? tEmails("followup_1")
                    : row.step === "followup_2"
                      ? tEmails("followup_2")
                      : row.variant
                        ? tEmails("initialVariant", { variant: row.variant })
                        : tEmails("initial")}
                </td>
                <td className="py-1.5 pr-3 text-right tabular-nums">
                  {row.sent}
                </td>
                <td className="py-1.5 pr-3 text-right tabular-nums">
                  {row.replied}
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {tEmails("rateValue", {
                    percent:
                      row.sent > 0
                        ? Math.round((row.replied / row.sent) * 100)
                        : 0,
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

type WeeksData = FunnelData["weeks"];

const weekRows = [
  "found",
  "researched",
  "sent",
  "replied",
  "spentUsd",
] as const satisfies readonly (keyof WeeksData["current"])[];

/** The weekly report: the last 7 days against the 7 before them. */
function Weeks({ weeks }: { weeks: WeeksData }) {
  const t = useScopedI18n("admin.manufacturers.agent.week");
  const format = useFormat();
  const show = (key: (typeof weekRows)[number], value: number) =>
    key === "spentUsd" ? format.usd(value) : String(value);

  return (
    <table className="w-full max-w-xl border-collapse text-body">
      <caption className="pb-1 text-left font-medium text-ink">
        {t("title")}
      </caption>
      <thead>
        <tr className="text-left text-meta text-ink-3">
          <th className="py-1 pr-3 font-normal">
            <span className="sr-only">{t("what")}</span>
          </th>
          <th className="py-1 pr-3 text-right font-normal">{t("current")}</th>
          <th className="py-1 pr-3 text-right font-normal">{t("previous")}</th>
          <th className="py-1 text-right font-normal">{t("difference")}</th>
        </tr>
      </thead>
      <tbody>
        {weekRows.map((key) => {
          const current = weeks.current[key];
          const previous = weeks.previous[key];
          const difference = current - previous;
          return (
            <tr key={key} className="border-card-border border-t">
              <th
                scope="row"
                className="py-1.5 pr-3 text-left font-normal text-ink-2"
              >
                {key === "found"
                  ? t("rows.found")
                  : key === "researched"
                    ? t("rows.researched")
                    : key === "sent"
                      ? t("rows.sent")
                      : key === "replied"
                        ? t("rows.replied")
                        : t("rows.spentUsd")}
              </th>
              <td className="py-1.5 pr-3 text-right tabular-nums">
                {show(key, current)}
              </td>
              <td className="py-1.5 pr-3 text-right tabular-nums">
                {show(key, previous)}
              </td>
              <td className="py-1.5 text-right tabular-nums text-ink-3">
                {difference === 0
                  ? t("same")
                  : `${difference > 0 ? "+" : "−"}${show(key, Math.abs(difference))}`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** How far the agent may go: its monthly budget and daily allowances. */
function LimitsForm({
  settings,
  saved,
}: {
  settings: Settings;
  saved: boolean;
}) {
  const t = useScopedI18n("admin.manufacturers.agent.limits");
  const id = useId();
  const update = useMutation(api.producerAgent.settings.update);
  const { run, error, pending } = useRun();
  const [values, setValues] = useState(() => ({
    monthlyBudgetUsd: String(settings.monthlyBudgetUsd),
    discoveriesPerWeek: String(settings.discoveriesPerWeek),
    researchPerDay: String(settings.researchPerDay),
    dossiersPerDay: String(settings.dossiersPerDay),
  }));
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setDone(false);
    const ok = await run(() =>
      update({
        monthlyBudgetUsd: Number(values.monthlyBudgetUsd),
        discoveriesPerWeek: Number(values.discoveriesPerWeek),
        researchPerDay: Number(values.researchPerDay),
        dossiersPerDay: Number(values.dossiersPerDay),
      }),
    );
    setDone(ok);
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <div className="flex flex-wrap items-end gap-3">
        {limitFields.map((field) => (
          <Field
            key={field.key}
            htmlFor={`${id}-${field.key}`}
            label={
              field.key === "monthlyBudgetUsd"
                ? t("monthlyBudgetUsd")
                : field.key === "discoveriesPerWeek"
                  ? t("discoveriesPerWeek")
                  : field.key === "researchPerDay"
                    ? t("researchPerDay")
                    : t("dossiersPerDay")
            }
          >
            <Input
              id={`${id}-${field.key}`}
              type="number"
              inputMode="decimal"
              min={0}
              max={field.max}
              step={field.step}
              required
              className="w-36"
              value={values[field.key]}
              onChange={(event) =>
                setValues({ ...values, [field.key]: event.target.value })
              }
            />
          </Field>
        ))}
        <Button type="submit" disabled={pending}>
          {t("save")}
        </Button>
      </div>
      <p className="m-0 text-body text-ink-3">{t("hint")}</p>
      {!saved && <p className="m-0 text-body text-ink-3">{t("defaults")}</p>}
      {done && (
        <p className="m-0 text-body text-ink-2" role="status">
          {t("saved")}
        </p>
      )}
      <ErrorText error={error} />
    </form>
  );
}
