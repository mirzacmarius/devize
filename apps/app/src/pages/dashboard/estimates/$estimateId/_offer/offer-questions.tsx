import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { StatusPill } from "@devize/ui/status-pill";
import { Switch } from "@devize/ui/switch";
import { cn } from "@devize/ui/utils";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { onIntentDialog } from "@/components/on-intent";
import { useRun } from "@/components/use-run";
import { useScopedI18n } from "@/locales/client";

// The dialog that answers them loads as it's about to open.
const QuestionsDialog = onIntentDialog(() =>
  import("./questions-dialog").then((module) => module.QuestionsDialog),
);

/**
 * The client's questions on a link, as the firm follows them: how many wait
 * for its answer, the dialog to answer them, and, while the link is live,
 * whether the assistant answers first.
 */
export function OfferQuestions({
  offerId,
  assistant,
  live,
}: {
  offerId: Id<"offers">;
  assistant: boolean;
  live: boolean;
}) {
  const t = useScopedI18n("offer.questions");
  const questions = useQuery(api.offers.questions.forOffer, { offerId });
  const setAssistant = useMutation(api.offers.offers.setAssistant);
  const run = useRun();
  const [open, setOpen] = useState(false);
  if (questions === undefined || (!live && questions.length === 0)) {
    return null;
  }
  const waiting = questions.filter((q) => q.status === "waiting").length;

  return (
    <div
      className={cn(
        "grid gap-2.5 rounded-md bg-sunken px-3 py-2.5",
        // What's asked of you comes before the link, which is already out.
        waiting > 0 && "order-first",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body font-medium text-ink">{t("title")}</span>
        {waiting > 0 && (
          <StatusPill tone="warning">
            {t("waiting", { count: waiting })}
          </StatusPill>
        )}
      </div>
      {/* When all of them are waiting, the line above has said how many. */}
      {waiting < questions.length || questions.length === 0 ? (
        <span className="text-meta text-ink-2">
          {questions.length === 0
            ? t("none")
            : t("count", { count: questions.length })}
        </span>
      ) : null}
      {questions.length > 0 && (
        <Button
          type="button"
          size="sm"
          variant={waiting > 0 ? "default" : "outline"}
          className="justify-self-start"
          {...QuestionsDialog.intent}
          onClick={() => setOpen(true)}
        >
          {waiting > 0 ? t("answer") : t("open")}
        </Button>
      )}
      {live && (
        <div className="flex items-start gap-3 border-t border-border pt-2.5">
          <Switch
            id={`offer-assistant-${offerId}`}
            checked={assistant}
            className="mt-0.5"
            onCheckedChange={(on) =>
              void run(
                () => setAssistant({ offerId, assistant: on }),
                on ? t("assistantOn") : t("assistantOff"),
              )
            }
          />
          <label
            htmlFor={`offer-assistant-${offerId}`}
            className="grid cursor-pointer gap-0.5"
          >
            <span className="text-body text-ink">{t("assistant")}</span>
            <span className="text-meta text-ink-3">{t("assistantHint")}</span>
          </label>
        </div>
      )}
      <QuestionsDialog.Component
        questions={questions}
        open={open}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
