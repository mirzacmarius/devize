import { api } from "@devize/backend/convex/_generated/api";
import type { Doc, Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "@/components/link";
import { useScopedI18n } from "@/locales/client";
import {
  ErrorText,
  Field,
  jobTone,
  manufacturerTone,
  NativeSelect,
  Pill,
  useFormat,
  useRun,
} from "../../_components/ui";

// The parts of the agent's panel shown when opened (ADR 0058).

const SHOWN = 10;

type ManufacturerStatus = Doc<"manufacturers">["status"];

// The reasons a priority is what it is, as producerAgent/lib/score.ts names
// them. A code the interface doesn't know yet shows as it is.
const partCodes = [
  "resource_firms",
  "search_firms",
  "existing_norms",
  "datasheets",
  "declared_consumption",
  "retailers",
  "size_large",
  "size_medium",
  "size_small",
  "size_unknown",
  "kind_importer",
  "kind_distributor",
  "not_researched",
  "company_contact",
  "contact_form",
  "no_contact",
  "published_norms",
  "claimed",
] as const;
type PartCode = (typeof partCodes)[number];
const isPartCode = (code: string): code is PartCode =>
  (partCodes as readonly string[]).includes(code);

const dossierStatuses = ["reading", "ready", "failed", "no_datasheet"] as const;
type DossierStatus = (typeof dossierStatuses)[number];
const isDossierStatus = (status: string): status is DossierStatus =>
  (dossierStatuses as readonly string[]).includes(status);

const replyKinds = [
  "interested",
  "question",
  "later",
  "declined",
  "stop",
  "norms_sent",
  "wrong_person",
  "auto_reply",
  "other",
] as const;
type ReplyKind = (typeof replyKinds)[number];
const isReplyKind = (kind: string): kind is ReplyKind =>
  (replyKinds as readonly string[]).includes(kind);

const jobStatuses = [
  "queued",
  "running",
  "needs_review",
  "succeeded",
  "failed",
] as const;
type JobStatus = (typeof jobStatuses)[number];
const isJobStatus = (status: string): status is JobStatus =>
  (jobStatuses as readonly string[]).includes(status);

/** The Producători in the order the agent works on them, and why. */
export function RankedSection() {
  const t = useScopedI18n("admin.manufacturers.agent.ranked");
  const tAdmin = useScopedI18n("admin");
  const ranked = useQuery(api.producerAgent.priority.ranked, { limit: 50 });
  const [all, setAll] = useState(false);

  if (ranked === undefined) {
    return <Loader2 className="size-5 animate-spin text-ink-3" />;
  }
  const rows = ranked.filter((row) => row.blocked === undefined);
  if (rows.length === 0) {
    return <p className="m-0 text-body text-ink-3">{t("empty")}</p>;
  }
  const shown = all ? rows : rows.slice(0, SHOWN);

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-body text-ink-3">{t("hint")}</p>
      <ol className="m-0 flex list-none flex-col p-0">
        {shown.map((row) => (
          <li
            key={row.manufacturerId}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-card-border border-t py-2"
          >
            <span
              className="w-8 font-medium tabular-nums text-ink"
              title={t("score")}
            >
              {row.score}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/admin/manufacturers/${row.manufacturerId}`}
                  className="font-medium text-ink hover:underline"
                >
                  {row.name}
                </Link>
                <Pill tone={manufacturerTone[row.status]}>
                  {tAdmin(
                    `status.manufacturer.${row.status as ManufacturerStatus}`,
                  )}
                </Pill>
                {row.dossier && isDossierStatus(row.dossier) && (
                  <span className="text-meta text-ink-3">
                    {t(`dossier.${row.dossier}`)}
                  </span>
                )}
              </span>
              <span className="text-meta text-ink-3">
                {[...row.parts]
                  .sort((a, b) => b.points - a.points)
                  .map((part) => {
                    const label = isPartCode(part.code)
                      ? t(`parts.${part.code}`)
                      : part.code;
                    const points =
                      part.points > 0 ? `+${part.points}` : `${part.points}`;
                    return part.detail
                      ? `${label} (${part.detail}) ${points}`
                      : `${label} ${points}`;
                  })
                  .join(" · ")}
              </span>
              {row.found && (
                <span className="text-meta text-ink-3">
                  {t("found", { reason: row.found.reason })}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {rows.length > SHOWN && (
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() => setAll(!all)}
        >
          {all ? t("fewer") : t("all", { count: rows.length })}
        </Button>
      )}
    </div>
  );
}

/** What the agent did, newest first, with a way to undo it. */
export function JournalSection() {
  const t = useScopedI18n("admin.manufacturers.agent.journal");
  const tReplies = useScopedI18n("admin.manufacturer.replies");
  const format = useFormat();
  const journal = useQuery(api.producerAgent.events.journal, {});
  const undo = useMutation(api.producerAgent.events.undo);
  const { run, error, pending } = useRun();
  const [all, setAll] = useState(false);
  const [undoing, setUndoing] = useState<Id<"agentEvents"> | null>(null);

  if (journal === undefined) {
    return <Loader2 className="size-5 animate-spin text-ink-3" />;
  }
  if (journal.length === 0) {
    return <p className="m-0 text-body text-ink-3">{t("empty")}</p>;
  }
  const shown = all ? journal : journal.slice(0, SHOWN);

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-body text-ink-3">{t("hint")}</p>
      <ErrorText error={error} />
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map((event) => (
          <li
            key={event._id}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-card-border border-t py-2 text-body"
          >
            <span className="w-40 shrink-0 text-meta text-ink-3">
              {format.date(event._creationTime)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-ink">{t(`kind.${event.kind}`)}</span>
                {event.manufacturerId ? (
                  <Link
                    href={`/admin/manufacturers/${event.manufacturerId}`}
                    className="font-medium text-ink hover:underline"
                  >
                    {event.firm}
                  </Link>
                ) : (
                  event.firm && (
                    <span className="font-medium text-ink-2">{event.firm}</span>
                  )
                )}
                {/* The firm opened its presentation: nobody here acted. */}
                {event.kind !== "presentation_viewed" && (
                  <span className="text-meta text-ink-3">
                    {event.byAgent
                      ? t("byAgent")
                      : t("byPerson", { name: event.userName ?? "" })}
                  </span>
                )}
              </span>
              {event.detail && (
                <span className="line-clamp-2 text-meta text-ink-3">
                  {/* Some kinds keep a code, which reads better as words. */}
                  {event.kind === "followup_drafted" &&
                  (event.detail === "followup_1" ||
                    event.detail === "followup_2")
                    ? t(`step.${event.detail}`)
                    : event.kind === "reply_logged" && isReplyKind(event.detail)
                      ? tReplies(`replyKind.${event.detail}`)
                      : event.kind === "dossier_started" &&
                          event.detail === "no_datasheet"
                        ? t("noDatasheet")
                        : event.detail}
                </span>
              )}
            </span>
            {event.undoneAt !== undefined ? (
              <Pill tone="neutral">{t("undone")}</Pill>
            ) : (
              event.canUndo && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending && undoing === event._id}
                  onClick={() => {
                    setUndoing(event._id);
                    run(() => undo({ eventId: event._id }));
                  }}
                >
                  {t("undo")}
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
      {journal.length > SHOWN && (
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() => setAll(!all)}
        >
          {all ? t("fewer") : t("all", { count: journal.length })}
        </Button>
      )}
    </div>
  );
}

/** A search for Producători in one category, now, and the latest searches. */
export function DiscoverySection() {
  const t = useScopedI18n("admin.manufacturers.agent.discovery");
  const tAdmin = useScopedI18n("admin");
  const format = useFormat();
  const id = useId();
  const categories = useQuery(api.producerAgent.discovery.categories);
  const runs = useQuery(api.producerAgent.discovery.runs);
  const start = useMutation(api.producerAgent.discovery.start);
  const { run, error, pending } = useRun();
  const [category, setCategory] = useState("");
  const [started, setStarted] = useState(false);

  if (categories === undefined || runs === undefined) {
    return <Loader2 className="size-5 animate-spin text-ink-3" />;
  }
  const chosen = category || categories[0]?.key || "";
  const names = new Map(categories.map((item) => [item.key, item.name]));

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-body text-ink-3">{t("hint")}</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setStarted(false);
          setStarted(await run(() => start({ category: chosen })));
        }}
      >
        <Field label={t("category")} htmlFor={`${id}-category`}>
          <NativeSelect
            id={`${id}-category`}
            className="w-80 max-w-full"
            value={chosen}
            onChange={(event) => setCategory(event.target.value)}
          >
            {categories.map((item) => (
              <option key={item.key} value={item.key}>
                {item.lastRunAt === undefined
                  ? t("option", { name: item.name, last: t("never") })
                  : t("option", {
                      name: item.name,
                      last: format.date(item.lastRunAt),
                    })}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button type="submit" disabled={pending || !chosen}>
          {t("start")}
        </Button>
      </form>
      {started && (
        <p className="m-0 text-body text-ink-2" role="status">
          {t("started")}
        </p>
      )}
      <ErrorText error={error} />

      <h3 className="m-0 font-medium text-body text-ink">{t("runs")}</h3>
      {runs.length === 0 ? (
        <p className="m-0 text-body text-ink-3">{t("none")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {runs.slice(0, SHOWN).map((item) => (
            <li
              key={item.aiJobId}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-card-border border-t py-2 text-body"
            >
              <span className="w-40 shrink-0 text-meta text-ink-3">
                {format.date(item.startedAt)}
              </span>
              <span className="min-w-0 flex-1 text-ink">
                {names.get(item.category) ?? item.category}
              </span>
              {isJobStatus(item.status) && (
                <Pill tone={jobTone[item.status]}>
                  {tAdmin(`status.job.${item.status}`)}
                </Pill>
              )}
              <span className="text-meta text-ink-3">
                {item.found !== undefined
                  ? t("result", {
                      found: item.found,
                      created: item.created ?? 0,
                    })
                  : null}
                {item.costUsd !== undefined && item.costUsd > 0
                  ? ` · ${t("cost", { cost: format.usd(item.costUsd) })}`
                  : null}
              </span>
              <span className="text-meta text-ink-3">
                {item.byAgent ? t("byAgent") : t("byPerson")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
