import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@devize/ui/dialog";
import { Input } from "@devize/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@devize/ui/select";
import { toast } from "@devize/ui/sonner";
import { useMutation } from "convex/react";
import { useState } from "react";
import { ConfirmDialogContent } from "@/components/confirm-dialog-content";
import { Field } from "@/components/field";
import { useRun } from "@/components/use-run";
import { todayInput } from "@/lib/format";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";
import type { Invoice } from "./types";

/** Deletes a draft, back to its Deviz or the invoices. */
export function DeleteDialog({
  invoice,
  open,
  onClose,
}: {
  invoice: Invoice;
  open: boolean;
  onClose: () => void;
}) {
  const t = useScopedI18n("invoices.page");
  const router = useRouter();
  const run = useRun();
  const remove = useMutation(api.invoices.invoices.remove);
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    const result = await run(
      () => remove({ invoiceId: invoice._id }),
      t("deleted"),
    );
    setBusy(false);
    if (result.ok) {
      router.push(
        invoice.estimate ? `/estimates/${invoice.estimate._id}` : "/invoices",
      );
    }
  };
  return (
    <ConfirmDialogContent
      open={open}
      onClose={onClose}
      title={t("deleteTitle")}
      description={t("deleteDescription")}
      confirm={t("deleteConfirm")}
      destructive
      busy={busy}
      onConfirm={confirm}
    />
  );
}

/** Cancels an issued invoice that never left the firm. */
export function CancelDialog({
  invoice,
  open,
  onClose,
}: {
  invoice: Invoice;
  open: boolean;
  onClose: () => void;
}) {
  const t = useScopedI18n("invoices.page");
  const run = useRun();
  const cancel = useMutation(api.invoices.invoices.cancel);
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    const result = await run(
      () => cancel({ invoiceId: invoice._id }),
      t("cancelled"),
    );
    setBusy(false);
    if (result.ok) {
      onClose();
    }
  };
  return (
    <ConfirmDialogContent
      open={open}
      onClose={onClose}
      title={t("cancelTitle", { code: invoice.code ?? t("draft") })}
      description={t("cancelDescription")}
      confirm={t("cancelConfirm")}
      destructive
      busy={busy}
      onConfirm={confirm}
    />
  );
}

/** Reverses an issued invoice with a storno, which opens in its place. */
export function StornoDialog({
  invoice,
  open,
  onClose,
}: {
  invoice: Invoice;
  open: boolean;
  onClose: () => void;
}) {
  const t = useScopedI18n("invoices.page");
  const tc = useScopedI18n("common");
  const router = useRouter();
  const run = useRun();
  const createStorno = useMutation(api.invoices.invoices.createStorno);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const code = invoice.code ?? t("draft");

  const storno = async () => {
    setBusy(true);
    const result = await run(
      () =>
        createStorno({
          invoiceId: invoice._id,
          reason: reason.trim() || undefined,
        }),
      t("stornoCreated"),
    );
    setBusy(false);
    if (result.ok) {
      onClose();
      router.push(`/invoices/${result.value}`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{t("stornoTitle", { code })}</DialogTitle>
          <DialogDescription>{t("stornoDescription")}</DialogDescription>
        </DialogHeader>
        <Field label={t("stornoReason")} htmlFor="storno-reason">
          <Input
            id="storno-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t("stornoReasonPlaceholder")}
            maxLength={200}
          />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button disabled={busy} onClick={storno}>
            {t("stornoConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Numbers the draft: the series it goes in and the day it is issued. */
export function IssueDialog({
  invoice,
  open,
  onClose,
}: {
  invoice: Invoice;
  open: boolean;
  onClose: () => void;
}) {
  const t = useScopedI18n("invoices.page");
  const tc = useScopedI18n("common");
  const run = useRun();
  const issue = useMutation(api.invoices.invoices.issue);
  // Without a series of its own, the firm's first invoice starts DVZ at 1.
  const fallback = { code: "DVZ", nextNumber: 1, isDefault: true };
  const options =
    invoice.seriesOptions.length > 0 ? invoice.seriesOptions : [fallback];
  const preferred =
    options.find((option) => option.isDefault) ?? options[0] ?? fallback;
  const [series, setSeries] = useState(preferred.code);
  const [date, setDate] = useState(() =>
    invoice.issueDate < todayInput() ? invoice.issueDate : todayInput(),
  );
  const [busy, setBusy] = useState(false);
  const errors = invoice.findings.filter(
    (finding) => finding.severity === "error",
  ).length;
  const chosen = options.find((option) => option.code === series) ?? preferred;

  const confirm = async () => {
    setBusy(true);
    const result = await run(() =>
      issue({ invoiceId: invoice._id, series, issueDate: date }),
    );
    setBusy(false);
    if (result.ok) {
      onClose();
      toast.success(t("issued", { code: result.value.code }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{t("issueTitle")}</DialogTitle>
          <DialogDescription>{t("issueDescription")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {options.length > 1 ? (
            <Field label={t("issueSeries")} htmlFor="issue-series">
              <Select value={series} onValueChange={setSeries}>
                <SelectTrigger id="issue-series">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.map((option) => (
                    <SelectItem key={option.code} value={option.code}>
                      {t("issueNext", {
                        code: option.code,
                        number: option.nextNumber,
                      })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : (
            <p className="m-0 text-body text-ink-2">
              {t("issueNext", {
                code: chosen.code,
                number: chosen.nextNumber,
              })}
            </p>
          )}
          <Field
            label={t("issueDate")}
            htmlFor="issue-date"
            hint={t("issueDateHint")}
          >
            <Input
              id="issue-date"
              type="date"
              value={date}
              max={todayInput()}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          {errors > 0 && (
            <p role="alert" className="m-0 text-body text-danger">
              {t("issueBlocked", { count: errors })}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button disabled={busy || errors > 0 || !date} onClick={confirm}>
            {t("issueConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
