import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { Input } from "@devize/ui/input";
import { toast } from "@devize/ui/sonner";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { type FormEvent, useId, useState } from "react";
import { useScopedI18n } from "@/locales/client";
import {
  ErrorText,
  Field,
  Pill,
  Textarea,
  useFormat,
  useRun,
} from "../../../_components/ui";
import type { Contact } from "./types";

// The parts of the relationship panel shown when opened (ADR 0062): the box
// for a pasted reply and the history.

type Timeline = NonNullable<
  FunctionReturnType<typeof api.producerAgent.relationship.get>
>["timeline"];

/**
 * Where a super admin pastes a reply from their mailbox. Claude sorts it,
 * acts on it and drafts the answer; the text itself is not kept.
 */
export function ReplyForm({
  manufacturerId,
  contacts,
}: {
  manufacturerId: Id<"manufacturers">;
  contacts: Contact[];
}) {
  const t = useScopedI18n("admin.manufacturer.replies");
  const id = useId();
  const sortReply = useAction(api.producerAgent.repliesAi.sort);
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const { run, error, pending } = useRun();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) {
      return;
    }
    await run(async () => {
      const saved = await sortReply({
        manufacturerId,
        text,
        from: from.trim() || undefined,
      });
      setText("");
      setFrom("");
      toast.success(t("form.done", { kind: t(`replyKind.${saved.kind}`) }));
    });
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <Field label={t("form.text")} htmlFor={`${id}-text`}>
        <Textarea
          id={`${id}-text`}
          rows={6}
          value={text}
          maxLength={20_000}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <Field label={t("form.from")} htmlFor={`${id}-from`}>
        <Input
          id={`${id}-from`}
          type="email"
          list={`${id}-contacts`}
          className="w-72"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <datalist id={`${id}-contacts`}>
          {contacts.map(
            (contact) =>
              contact.email &&
              !contact.suppressed && (
                <option key={contact._id} value={contact.email} />
              ),
          )}
        </datalist>
      </Field>
      <p className="m-0 text-body text-ink-3">{t("form.fromHint")}</p>
      <p className="m-0 text-body text-ink-3">{t("form.privacy")}</p>
      <div>
        <Button type="submit" disabled={pending || !text.trim()}>
          {t("form.submit")}
        </Button>
      </div>
      <ErrorText error={error} />
    </form>
  );
}

/** What happened with the firm, newest first. */
export function TimelineList({ timeline }: { timeline: Timeline }) {
  const t = useScopedI18n("admin.manufacturer.replies");
  const format = useFormat();
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0 text-body">
      {timeline.map((entry) => (
        <li key={`${entry.kind}-${entry.at}`} className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-ink-3">{format.date(entry.at)}</span>
            {entry.kind === "reply" ? (
              <>
                <Pill>{t(`replyKind.${entry.replyKind}`)}</Pill>
                {entry.needsOwner && (
                  <Pill tone="warning">{t("needsOwner")}</Pill>
                )}
                {entry.comeBackAt !== undefined && (
                  <span className="text-ink-3">
                    {t("comeBackOn", { date: format.date(entry.comeBackAt) })}
                  </span>
                )}
              </>
            ) : entry.kind === "norms" ? (
              <span className="text-ink-2">
                {t("timeline.norms", { file: entry.fileName })}
              </span>
            ) : (
              <span className="text-ink-2">{t(`timeline.${entry.kind}`)}</span>
            )}
          </div>
          {entry.kind === "email" && (
            <span className="text-ink-3">{entry.subject}</span>
          )}
          {entry.kind === "reply" && (
            <span className="text-ink-2">{entry.summary}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
