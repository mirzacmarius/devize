import { api } from "@devize/backend/convex/_generated/api";
import type { Doc } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@devize/ui/dialog";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@devize/ui/dropdown-menu";
import { toast } from "@devize/ui/sonner";
import { useMutation } from "convex/react";
import { useState } from "react";
import { Link } from "@/components/link";
import type { intentProps } from "@/components/on-intent";
import { useRun } from "@/components/use-run";
import { estimateCode } from "@/lib/format";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";
import { panelIntent } from "./panels";
import { useRefreshedMessage } from "./refreshed-message";
import type { Estimate, OpenPanel, Updates } from "./types";
import { useChecks } from "./use-checks";

type Status = Doc<"estimates">["status"];

/** The header's menu of a Deviz (estimate-actions.tsx), by where it's at. */
export function EstimateMenu({
  estimate,
  linkInUse,
  midWork,
  invoices,
  invoicing,
  billing,
  open,
  onCopy,
  onStatus,
  onConfirm,
  onSaveTemplate,
  saveTemplateIntent,
}: {
  estimate: Estimate;
  // The client's link is out or accepted, so no other Ofertă is made.
  linkInUse: boolean;
  // Its Situații are under way, so the final invoice waits here.
  midWork: boolean;
  invoices: { key: string; label: string; run: () => void }[];
  invoicing: boolean;
  // The header's main button bills it.
  billing: boolean;
  open: OpenPanel;
  onCopy: (asRevision: boolean) => void;
  onStatus: (next: Status, success: string) => void;
  onConfirm: (dialog: "send" | "delete") => void;
  onSaveTemplate: () => void;
  // Starts loading the Șablon's dialog as it's about to be chosen.
  saveTemplateIntent: ReturnType<typeof intentProps>;
}) {
  const t = useScopedI18n("estimate");
  const tBasket = useScopedI18n("prices.basket");
  const tMaterials = useScopedI18n("materials");
  const tProgress = useScopedI18n("progress");
  const tTemplates = useScopedI18n("templates.save");
  const tTarget = useScopedI18n("targetPrice");
  const run = useRun();
  const refreshPrices = useMutation(api.estimates.lineItems.refreshPrices);
  const refreshedMessage = useRefreshedMessage();
  const { status } = estimate;
  const estimateId = estimate._id;
  const empty = estimate.lineItems.length === 0;

  const refresh = async () => {
    const result = await run(() => refreshPrices({ estimateId }));
    if (result.ok) {
      toast.success(refreshedMessage(result.value));
    }
  };

  return (
    <DropdownMenuContent align="end" className="min-w-56">
      {status === "draft" ? (
        <>
          {!linkInUse && (
            <DropdownMenuItem
              disabled={empty}
              onSelect={() => onConfirm("send")}
            >
              {t("actions.markSent")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            {...panelIntent("details")}
            onSelect={() => open({ kind: "details" })}
          >
            {t("actions.details")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            {...panelIntent("markups")}
            onSelect={() => open({ kind: "markups" })}
          >
            {t("actions.markups")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={estimate.lineItems.length === 0}
            {...panelIntent("target")}
            onSelect={() => open({ kind: "target" })}
          >
            {tTarget("open")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void refresh()}>
            {t("actions.refreshPrices")}
          </DropdownMenuItem>
        </>
      ) : (
        <>
          {invoices.map((action) => (
            <DropdownMenuItem
              key={action.key}
              disabled={invoicing}
              onSelect={action.run}
            >
              {action.label}
            </DropdownMenuItem>
          ))}
          {billing && (
            <DropdownMenuItem onSelect={() => onCopy(true)}>
              {t("actions.newRevision")}
            </DropdownMenuItem>
          )}
          {status === "sent" && (
            <>
              <DropdownMenuItem
                className="sm:hidden"
                onSelect={() => onStatus("rejected", t("actions.rejectedDone"))}
              >
                {t("actions.markRejected")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onCopy(true)}>
                {t("actions.newRevision")}
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuItem
            onSelect={() => onStatus("draft", t("actions.reopened"))}
          >
            {t("actions.backToDraft")}
          </DropdownMenuItem>
          {status !== "archived" && (
            <DropdownMenuItem
              onSelect={() => onStatus("archived", t("actions.archivedDone"))}
            >
              {t("actions.archive")}
            </DropdownMenuItem>
          )}
        </>
      )}
      <DropdownMenuItem asChild>
        <Link href={`/estimates/${estimateId}/basket`}>{tBasket("open")}</Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link href={`/estimates/${estimateId}/materials`}>
          {tMaterials("open")}
        </Link>
      </DropdownMenuItem>
      {status === "accepted" && !midWork && (
        <DropdownMenuItem asChild>
          <Link href={`/estimates/${estimateId}/progress`}>
            {tProgress("open")}
          </Link>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={() => onCopy(false)}>
        {t("actions.copy")}
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={estimate.lineItems.length === 0}
        {...saveTemplateIntent}
        onSelect={onSaveTemplate}
      >
        {tTemplates("action")}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="text-danger focus:text-danger"
        onSelect={() => onConfirm("delete")}
      >
        {t("actions.delete")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}

/** Asks before marking a Deviz sent, with the checks it still fails. */
export function SendDialog({
  estimate,
  updates,
  open,
  onClose,
}: {
  estimate: Estimate;
  updates: Updates | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const t = useScopedI18n("estimate");
  const tc = useScopedI18n("common");
  const run = useRun();
  const setStatus = useMutation(api.estimates.estimates.setStatus);
  const [busy, setBusy] = useState(false);
  const { checks } = useChecks(estimate, updates);
  const failedChecks = checks.filter(
    (check) => check.state === "failed",
  ).length;
  const code = estimateCode(estimate.number, estimate.revision);
  const send = async () => {
    setBusy(true);
    await run(
      () => setStatus({ estimateId: estimate._id, status: "sent" }),
      t("send.done"),
    );
    setBusy(false);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{t("send.title", { code })}</DialogTitle>
          <DialogDescription>{t("send.description")}</DialogDescription>
        </DialogHeader>
        {failedChecks > 0 && (
          <p role="alert" className="m-0 text-body text-danger">
            {t("send.failedChecks", { count: failedChecks })}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button disabled={busy} onClick={send}>
            {t("send.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Asks before deleting a Deviz, then goes back to the list. */
export function DeleteDialog({
  estimate,
  open,
  onClose,
}: {
  estimate: Estimate;
  open: boolean;
  onClose: () => void;
}) {
  const t = useScopedI18n("estimate");
  const tc = useScopedI18n("common");
  const router = useRouter();
  const run = useRun();
  const remove = useMutation(api.estimates.estimates.remove);
  const [busy, setBusy] = useState(false);
  const code = estimateCode(estimate.number, estimate.revision);
  const deleteEstimate = async () => {
    setBusy(true);
    const result = await run(
      () => remove({ estimateId: estimate._id }),
      t("actions.deleted", { code }),
    );
    if (result.ok) {
      router.push("/estimates");
    } else {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{t("deleteDialog.title", { code })}</DialogTitle>
          <DialogDescription>{t("deleteDialog.description")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={deleteEstimate}
          >
            {t("deleteDialog.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
