import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { toast } from "@devize/ui/sonner";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { useRun } from "@/components/use-run";
import { useScopedI18n } from "@/locales/client";
import { messageTone, Panel, Pill, useFormat } from "../../../_components/ui";
import { EmailEditor, MessageHistory } from "./email-panel";
import { ReplyForm, TimelineList } from "./replies-pane";
import type { Contact, Message } from "./types";

const toggleClass =
  "w-fit cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-body text-ink-2 hover:text-ink";

/**
 * The firm's relationship with Devize (ADR 0062): where it stands and the
 * next step, the follow-ups and answers waiting for approval, a box to paste
 * the firm's reply for Claude to sort, and the history. The page loads it
 * after its first view.
 */
export function RelationshipPanel({
  manufacturerId,
  messages,
  contacts,
}: {
  manufacturerId: Id<"manufacturers">;
  // The follow-ups and answers to the firm's replies.
  messages: Message[];
  contacts: Contact[];
}) {
  const t = useScopedI18n("admin.manufacturer.relationship");
  const tAdmin = useScopedI18n("admin");
  const format = useFormat();
  const relationship = useQuery(api.producerAgent.relationship.get, {
    manufacturerId,
  });
  const [pasting, setPasting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const open = messages.filter(
    (message) => message.status === "draft" || message.status === "approved",
  );
  const done = messages.filter((message) => !open.includes(message));

  const next = relationship?.next;
  const nextText = !next
    ? null
    : next.step === "wait_reply"
      ? next.at === undefined
        ? t("next.wait_last")
        : t("waitReply", { date: format.date(next.at) })
      : next.step === "come_back"
        ? next.at === undefined
          ? t("next.come_back_open")
          : t("comeBack", { date: format.date(next.at) })
        : t(`next.${next.step}`);

  return (
    <Panel
      title={t("title")}
      description={t("description")}
      actions={relationship && <Pill>{t(`stage.${relationship.stage}`)}</Pill>}
    >
      {nextText && <p className="m-0 text-body text-ink">{nextText}</p>}

      {open.map((message) => (
        <div key={message._id} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-body text-ink-2">
              {t(`step.${message.step}`)}
            </span>
            <Pill tone={messageTone[message.status]}>
              {tAdmin(`status.message.${message.status}`)}
            </Pill>
          </div>
          <EmailEditor
            key={`${message._id}-${message.updatedAt}-${message.status}`}
            message={message}
            contacts={contacts}
          />
        </div>
      ))}

      <Presentation manufacturerId={manufacturerId} />

      <button
        type="button"
        className={toggleClass}
        aria-expanded={pasting}
        onClick={() => setPasting(!pasting)}
      >
        {t("pasteToggle")}
      </button>
      {pasting && (
        <ReplyForm manufacturerId={manufacturerId} contacts={contacts} />
      )}

      {relationship && relationship.timeline.length > 0 && (
        <>
          <button
            type="button"
            className={toggleClass}
            aria-expanded={showHistory}
            onClick={() => setShowHistory(!showHistory)}
          >
            {t("history")}
          </button>
          {showHistory && <TimelineList timeline={relationship.timeline} />}
        </>
      )}
      <MessageHistory history={done} />
    </Panel>
  );
}

/**
 * The page presenting Devize to the firm (ADR 0058): whether it was opened,
 * the link to copy, and a button to make one to send by hand.
 */
function Presentation({
  manufacturerId,
}: {
  manufacturerId: Id<"manufacturers">;
}) {
  const t = useScopedI18n("admin.manufacturer.relationship.presentation");
  const format = useFormat();
  const presentation = useQuery(
    api.producerAgent.presentations.forManufacturer,
    { manufacturerId },
  );
  const create = useMutation(api.producerAgent.presentations.create);
  const run = useRun();
  const [busy, setBusy] = useState(false);
  // Read once: a link that expires while the page is open still shows valid.
  const [now] = useState(() => Date.now());

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("copied"));
    } catch {
      // The link stays on screen to copy by hand.
    }
  };
  const make = async () => {
    setBusy(true);
    const result = await run(() => create({ manufacturerId }));
    setBusy(false);
    if (result.ok && result.value.url) {
      await copy(result.value.url);
    }
  };

  if (presentation === undefined) {
    return null;
  }
  const expired = presentation !== null && presentation.expiresAt <= now;
  return (
    <div className="grid gap-2">
      <span className="font-medium text-body text-ink-2">{t("title")}</span>
      {presentation === null ? (
        <p className="m-0 text-body text-ink-3">{t("none")}</p>
      ) : (
        <>
          <p className="m-0 text-body text-ink">
            {presentation.lastViewedAt === undefined
              ? t("notOpened")
              : t("opened", {
                  count: presentation.views,
                  date: format.date(presentation.lastViewedAt),
                })}{" "}
            {expired
              ? t("expired", { date: format.date(presentation.expiresAt) })
              : t("expires", { date: format.date(presentation.expiresAt) })}
          </p>
          {presentation.url === null ? (
            <p className="m-0 text-body text-ink-3">{t("noSite")}</p>
          ) : (
            !expired && (
              <p className="m-0 break-all font-mono text-meta text-ink-2">
                {presentation.url}
              </p>
            )
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {presentation?.url && !expired ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => copy(presentation.url ?? "")}
          >
            {t("copy")}
          </Button>
        ) : (
          <Button size="sm" variant="outline" disabled={busy} onClick={make}>
            {t("create")}
          </Button>
        )}
      </div>
    </div>
  );
}
