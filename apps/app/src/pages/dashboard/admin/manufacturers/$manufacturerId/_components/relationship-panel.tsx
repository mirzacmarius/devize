import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { useState } from "react";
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
