import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@devize/ui/dialog";
import { Icons } from "@devize/ui/icons";
import { Input } from "@devize/ui/input";
import { Textarea } from "@devize/ui/textarea";
import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { DecimalInput } from "@/components/decimal-input";
import { Field } from "@/components/field";
import { SegmentedControl } from "@/components/segmented-control";
import { useRun } from "@/components/use-run";
import { formatInputNumber, parseDecimal, todayInput } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import type { Guarantee } from "./types";

type Stage = "completion" | "final";
type Method = NonNullable<Guarantee["guarantee"]>["method"];

/** The guarantee's share and how it is held. */
export function GuaranteeDialog({
  estimateId,
  guarantee,
  open,
  onClose,
}: {
  estimateId: Id<"estimates">;
  guarantee: Guarantee;
  open: boolean;
  onClose: () => void;
}) {
  const tc = useScopedI18n("common");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent closeLabel={tc("close")} className="max-w-md">
        {open && (
          <GuaranteeForm
            estimateId={estimateId}
            guarantee={guarantee}
            onDone={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function GuaranteeForm({
  estimateId,
  guarantee,
  onDone,
}: {
  estimateId: Id<"estimates">;
  guarantee: Guarantee;
  onDone: () => void;
}) {
  const t = useScopedI18n("progress.guaranteeDialog");
  const tMethods = useScopedI18n("progress.guarantee.methods");
  const tc = useScopedI18n("common");
  const locale = useCurrentLocale();
  const run = useRun();
  const set = useMutation(api.progress.guarantees.set);
  const current = guarantee.guarantee;
  const [percent, setPercent] = useState(
    formatInputNumber(current?.percent ?? 5, locale),
  );
  const [method, setMethod] = useState<Method>(current?.method ?? "retention");
  const [issuer, setIssuer] = useState(current?.instrument?.issuer ?? "");
  const [reference, setReference] = useState(
    current?.instrument?.reference ?? "",
  );
  const [amount, setAmount] = useState(
    current?.instrument
      ? formatInputNumber(current.instrument.amount, locale)
      : "",
  );
  const [validUntil, setValidUntil] = useState(
    current?.instrument?.validUntil ?? "",
  );
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const share = parseDecimal(percent);
    if (share === undefined || share < 0 || share > 10) {
      setError(t("invalidPercent"));
      return;
    }
    const sum = amount.trim() ? parseDecimal(amount) : 0;
    if (method === "instrument" && (sum === undefined || sum < 0)) {
      setError(t("invalidAmount"));
      return;
    }
    setError(undefined);
    setSaving(true);
    const result = await run(
      () =>
        set({
          estimateId,
          percent: share,
          method,
          instrument:
            method === "instrument"
              ? {
                  issuer: issuer.trim(),
                  reference: reference.trim(),
                  amount: sum ?? 0,
                  validUntil: validUntil || undefined,
                }
              : undefined,
        }),
      t("saved"),
    );
    setSaving(false);
    if (result.ok) {
      onDone();
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <Field
        label={t("percent")}
        htmlFor="guarantee-percent"
        hint={t("percentHint")}
        error={error === t("invalidPercent") ? error : undefined}
      >
        <DecimalInput
          id="guarantee-percent"
          suffix="%"
          value={percent}
          onChange={(event) => setPercent(event.target.value)}
          required
        />
      </Field>
      <Field label={t("method")}>
        <SegmentedControl
          label={t("method")}
          value={method}
          options={[
            { value: "retention", label: tMethods("retention") },
            { value: "instrument", label: tMethods("instrument") },
          ]}
          onChange={setMethod}
        />
      </Field>
      {method === "instrument" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("issuer")} htmlFor="guarantee-issuer">
            <Input
              id="guarantee-issuer"
              value={issuer}
              placeholder={t("issuerPlaceholder")}
              maxLength={200}
              onChange={(event) => setIssuer(event.target.value)}
            />
          </Field>
          <Field label={t("reference")} htmlFor="guarantee-reference">
            <Input
              id="guarantee-reference"
              value={reference}
              maxLength={100}
              onChange={(event) => setReference(event.target.value)}
            />
          </Field>
          <Field
            label={t("amount")}
            htmlFor="guarantee-amount"
            error={error === t("invalidAmount") ? error : undefined}
          >
            <DecimalInput
              id="guarantee-amount"
              suffix="lei"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </Field>
          <Field label={t("validUntil")} htmlFor="guarantee-valid">
            <Input
              id="guarantee-valid"
              type="date"
              value={validUntil}
              onChange={(event) => setValidUntil(event.target.value)}
            />
          </Field>
        </div>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          {tc("cancel")}
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Icons.Loader className="animate-spin" aria-hidden />}
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A part of the guarantee given back, at one of the two receptions. */
export function ReleaseDialog({
  estimateId,
  guarantee,
  open,
  onClose,
}: {
  estimateId: Id<"estimates">;
  guarantee: Guarantee;
  open: boolean;
  onClose: () => void;
}) {
  const tc = useScopedI18n("common");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent closeLabel={tc("close")} className="max-w-md">
        {open && (
          <ReleaseForm
            estimateId={estimateId}
            guarantee={guarantee}
            onDone={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReleaseForm({
  estimateId,
  guarantee,
  onDone,
}: {
  estimateId: Id<"estimates">;
  guarantee: Guarantee;
  onDone: () => void;
}) {
  const t = useScopedI18n("progress.releaseDialog");
  const tStages = useScopedI18n("progress.stages");
  const tc = useScopedI18n("common");
  const locale = useCurrentLocale();
  const run = useRun();
  const release = useMutation(api.progress.guarantees.release);
  // The stage still owed, and what is left of it.
  const owed = (stage: Stage) =>
    Math.max(
      0,
      Math.round(
        (guarantee.stages[stage].amount - guarantee.stages[stage].released) *
          100,
      ) / 100,
    );
  const [stage, setStage] = useState<Stage>(
    owed("completion") > 0 ? "completion" : "final",
  );
  const [amount, setAmount] = useState(() =>
    formatInputNumber(
      owed(owed("completion") > 0 ? "completion" : "final"),
      locale,
    ),
  );
  const [date, setDate] = useState(todayInput());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const pickStage = (next: Stage) => {
    setStage(next);
    setAmount(formatInputNumber(owed(next), locale));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const sum = parseDecimal(amount);
    if (sum === undefined || sum <= 0) {
      setError(t("invalidAmount"));
      return;
    }
    setError(undefined);
    setSaving(true);
    const result = await run(
      () =>
        release({
          estimateId,
          stage,
          amount: sum,
          date,
          note: note.trim() || undefined,
        }),
      t("saved"),
    );
    setSaving(false);
    if (result.ok) {
      onDone();
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <Field label={t("stage")}>
        <SegmentedControl
          label={t("stage")}
          value={stage}
          options={[
            { value: "completion", label: tStages("completion") },
            { value: "final", label: tStages("final") },
          ]}
          onChange={pickStage}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("amount")} htmlFor="release-amount" error={error}>
          <DecimalInput
            id="release-amount"
            suffix="lei"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </Field>
        <Field label={t("date")} htmlFor="release-date">
          <Input
            id="release-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </Field>
      </div>
      <Field label={t("note")} htmlFor="release-note">
        <Textarea
          id="release-note"
          value={note}
          rows={2}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          {tc("cancel")}
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Icons.Loader className="animate-spin" aria-hidden />}
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
