import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@devize/ui/dropdown-menu";
import { Icons } from "@devize/ui/icons";
import { useQuery } from "convex/react";
import { Download } from "lucide-react";
import { useState } from "react";
import { Link } from "@/components/link";
import { onIntentDialog } from "@/components/on-intent";
import { useScopedI18n } from "@/locales/client";
import type { Invoice } from "./types";
import { useDownloadInvoice } from "./use-download-invoice";

type Open = "issue" | "delete" | "storno" | "cancel" | null;

// The dialogs with a form load as they're about to open (byte budgets,
// ADR 0063).
const IssueDialog = onIntentDialog(() =>
  import("./invoice-dialogs").then((module) => module.IssueDialog),
);
const StornoDialog = onIntentDialog(() =>
  import("./invoice-dialogs").then((module) => module.StornoDialog),
);
const DeleteDialog = onIntentDialog(() =>
  import("./invoice-dialogs").then((module) => module.DeleteDialog),
);
const CancelDialog = onIntentDialog(() =>
  import("./invoice-dialogs").then((module) => module.CancelDialog),
);

/**
 * The header's actions, which follow the invoice's life: issue a draft or
 * delete it; download an issued one as PDF, reverse it with a storno, or
 * cancel one that never left the firm. Its XML is on the e-Factura card.
 */
export function InvoiceActions({ invoice }: { invoice: Invoice }) {
  const t = useScopedI18n("invoices.page");
  const tc = useScopedI18n("common");
  const user = useQuery(api.users.getUser);
  const download = useDownloadInvoice();
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const draft = invoice.status === "draft";
  const live = invoice.status === "issued" || invoice.status === "paid";
  const canStorno =
    live && invoice.kind !== "storno" && invoice.stornoedBy === null;
  const canCancel =
    invoice.canCancel &&
    invoice.status === "issued" &&
    invoice.efactura.status === "not_sent" &&
    invoice.payments.length === 0 &&
    invoice.stornoedBy === null;

  const close = () => setOpen(null);

  const withBusy = async (action: () => Promise<boolean>) => {
    setBusy(true);
    const done = await action();
    setBusy(false);
    return done;
  };

  return (
    <>
      <Button
        variant="outline"
        disabled={busy}
        onClick={() =>
          withBusy(() => download.pdf(invoice, user?.name ?? undefined))
        }
      >
        <Download aria-hidden />
        {t("pdf")}
      </Button>
      {draft && (
        <Button
          {...IssueDialog.intent}
          onClick={() => setOpen("issue")}
          disabled={busy}
        >
          {t("issue")}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            // The dots end on the page's edge, not the button's.
            className="sm:-mr-2.5"
            aria-label={tc("actions")}
          >
            <Icons.More aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          {invoice.estimate && (
            <DropdownMenuItem asChild>
              <Link href={`/estimates/${invoice.estimate._id}`}>
                {t("deviz", { code: invoice.estimate.code })}
              </Link>
            </DropdownMenuItem>
          )}
          {canStorno && (
            <DropdownMenuItem
              {...StornoDialog.intent}
              onSelect={() => setOpen("storno")}
            >
              {t("storno")}
            </DropdownMenuItem>
          )}
          {(draft || canCancel) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-danger focus:text-danger"
                {...(draft ? DeleteDialog.intent : CancelDialog.intent)}
                onSelect={() => setOpen(draft ? "delete" : "cancel")}
              >
                {draft ? t("delete") : t("cancel")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {draft && (
        <IssueDialog.Component
          invoice={invoice}
          open={open === "issue"}
          onClose={close}
        />
      )}
      <DeleteDialog.Component
        invoice={invoice}
        open={open === "delete"}
        onClose={close}
      />
      <CancelDialog.Component
        invoice={invoice}
        open={open === "cancel"}
        onClose={close}
      />
      <StornoDialog.Component
        invoice={invoice}
        open={open === "storno"}
        onClose={close}
      />
    </>
  );
}
