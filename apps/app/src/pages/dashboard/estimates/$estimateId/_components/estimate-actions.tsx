import { api } from "@devize/backend/convex/_generated/api";
import type { Doc } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@devize/ui/dropdown-menu";
import { Icons } from "@devize/ui/icons";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Link } from "@/components/link";
import {
  intentProps,
  OnceShown,
  onIntent,
  onIntentDialog,
  useIdlePreload,
} from "@/components/on-intent";
import { useRun } from "@/components/use-run";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";
import { useInvoiceActions } from "../_invoices/use-invoice-actions";
import { panelIntent } from "./panels";
import type { Estimate, OpenPanel, Updates } from "./types";

// Saving the Deviz as a Șablon loads as it's about to be chosen; the menu,
// and the dialogs that ask before sending or deleting, once the browser is
// idle or as they're about to open (byte budgets, ADR 0063).
const SaveTemplateDialog = onIntentDialog(() =>
  import("./save-template").then((module) => module.SaveTemplateDialog),
);
const menuModule = () => import("./estimate-menu");
const menu = onIntent(() => menuModule().then((module) => module.EstimateMenu));
const EstimateMenu = { ...menu, intent: intentProps(menu.preload) };
const SendDialog = onIntentDialog(() =>
  menuModule().then((module) => module.SendDialog),
);
const DeleteDialog = onIntentDialog(() =>
  menuModule().then((module) => module.DeleteDialog),
);

type Status = Doc<"estimates">["status"];

/**
 * The header's actions, which follow the Deviz's life: make the client's
 * Ofertă from a draft, record the client's answer, start a revision to change
 * a sent one, bill an accepted one. Marking a draft sent is for one that left
 * some other way.
 */
export function EstimateActions({
  estimate,
  updates,
  open,
  fill = false,
}: {
  estimate: Estimate;
  updates: Updates | undefined;
  open: OpenPanel;
  // On a phone the main action takes the bar, while nothing else is beside it.
  fill?: boolean;
}) {
  const t = useScopedI18n("estimate");
  const tc = useScopedI18n("common");
  const router = useRouter();
  const run = useRun();
  const setStatus = useMutation(api.estimates.estimates.setStatus);
  const duplicate = useMutation(api.estimates.estimates.duplicate);
  const offer = useQuery(api.offers.offers.forEstimate, {
    estimateId: estimate._id,
  });
  const [confirm, setConfirm] = useState<"send" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Each opening starts the menu afresh.
  const [menuOpened, setMenuOpened] = useState(0);
  const openMenu = (next: boolean) => {
    setMenuOpen(next);
    if (next) {
      setMenuOpened((count) => count + 1);
    }
  };
  useIdlePreload(EstimateMenu.preload);
  const { status } = estimate;
  const estimateId = estimate._id;
  const invoicing = useInvoiceActions(estimateId, status === "accepted");
  const [nextInvoice, ...laterInvoices] = invoicing.actions;
  const work = useQuery(
    api.progress.statements.forEstimate,
    status === "accepted" ? { estimateId } : "skip",
  );
  // While the work goes on, what comes next is its next Situație; the final
  // invoice waits in the menu.
  const midWork =
    nextInvoice?.key === "final" &&
    work !== undefined &&
    work.statements.length > 0 &&
    work.executed.percent < 100;
  const menuInvoices = midWork ? invoicing.actions : laterInvoices;
  const primaryClass = fill ? "max-sm:flex-1" : undefined;

  const changeStatus = async (next: Status, success: string) => {
    setBusy(true);
    await run(() => setStatus({ estimateId, status: next }), success);
    setBusy(false);
  };

  const copy = async (asRevision: boolean) => {
    setBusy(true);
    const result = await run(
      () => duplicate({ estimateId, asRevision }),
      asRevision ? t("actions.revisionCreated") : t("actions.copyCreated"),
    );
    setBusy(false);
    if (result.ok) {
      router.push(`/estimates/${result.value}`);
    }
  };

  const empty = estimate.lineItems.length === 0;
  // Only one link at a time, and none once one is accepted.
  const linkInUse =
    offer?.status === "sent" ||
    offer?.status === "viewed" ||
    offer?.status === "accepted";

  const primary =
    status === "draft" ? (
      // An empty draft's next step is in its Articole.
      empty ? null : linkInUse ? (
        <Button
          className={primaryClass}
          onClick={() => setConfirm("send")}
          disabled={busy}
        >
          {t("actions.markSent")}
        </Button>
      ) : (
        <Button
          className={primaryClass}
          {...panelIntent("offer")}
          onClick={() => open({ kind: "offer" })}
          disabled={busy}
        >
          {t("actions.createOffer")}
        </Button>
      )
    ) : status === "sent" ? (
      <Button
        className={primaryClass}
        onClick={() => changeStatus("accepted", t("actions.acceptedDone"))}
        disabled={busy}
      >
        {t("actions.markAccepted")}
      </Button>
    ) : midWork ? (
      <Button className={primaryClass} asChild>
        <Link href={`/estimates/${estimateId}/progress`}>
          {t("actions.openProgress")}
        </Link>
      </Button>
    ) : nextInvoice ? (
      // Once accepted, what comes next is billing it.
      <Button
        className={primaryClass}
        onClick={nextInvoice.run}
        disabled={busy || invoicing.busy}
      >
        {nextInvoice.label}
      </Button>
    ) : (
      <Button
        variant={status === "accepted" ? "outline" : "default"}
        className={primaryClass}
        onClick={() => copy(true)}
        disabled={busy}
      >
        {t("actions.newRevision")}
      </Button>
    );

  return (
    <>
      {status === "sent" && (
        <Button
          variant="outline"
          className="max-sm:hidden"
          onClick={() => changeStatus("rejected", t("actions.rejectedDone"))}
          disabled={busy}
        >
          {t("actions.markRejected")}
        </Button>
      )}
      {primary}
      <DropdownMenu open={menuOpen} onOpenChange={openMenu}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            // The dots end on the page's edge, not the button's.
            className="max-sm:ml-auto max-sm:border max-sm:border-control sm:-mr-2.5"
            aria-label={tc("actions")}
            {...EstimateMenu.intent}
          >
            <Icons.More aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <OnceShown when={menuOpen}>
          <EstimateMenu.Component
            key={menuOpened}
            estimate={estimate}
            linkInUse={linkInUse}
            midWork={midWork}
            invoices={menuInvoices}
            invoicing={invoicing.busy}
            billing={nextInvoice !== undefined}
            open={open}
            onCopy={copy}
            onStatus={changeStatus}
            onConfirm={setConfirm}
            onSaveTemplate={() => setSavingTemplate(true)}
            saveTemplateIntent={SaveTemplateDialog.intent}
          />
        </OnceShown>
      </DropdownMenu>

      <SaveTemplateDialog.Component
        estimate={estimate}
        open={savingTemplate}
        onOpenChange={setSavingTemplate}
      />

      <SendDialog.Component
        estimate={estimate}
        updates={updates}
        open={confirm === "send"}
        onClose={() => setConfirm(null)}
      />
      <DeleteDialog.Component
        estimate={estimate}
        open={confirm === "delete"}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
