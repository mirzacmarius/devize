import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { toast } from "@devize/ui/sonner";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { FileArchive, Send } from "lucide-react";
import { useState } from "react";
import { saveFile } from "@/components/documents/use-download-documents";
import { EfacturaPill, type EfacturaStatus } from "@/components/invoice-status";
import { Link } from "@/components/link";
import { useErrorMessage } from "@/components/use-error-message";
import { useRun } from "@/components/use-run";
import { WarningNote } from "@/components/warning-note";
import { formatDay, formatTime } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import type { Invoice } from "./types";
import { XmlButton } from "./xml-button";

type Sending = FunctionReturnType<typeof api.efactura.send.forInvoice>;
type Upload = Sending["uploads"][number];

/** An upload's state as the invoice's pill reads it. */
const pillStatus = (status: Upload["status"]): EfacturaStatus =>
  status === "queued" ? "uploading" : status;

/** Downloads ANAF's .zip for a sending: the signed invoice, or its errors. */
function useDownloadResponse(invoiceId: Id<"invoices">) {
  const convex = useConvex();
  const errorMessage = useErrorMessage();
  return async (uploadId: Id<"efacturaUploads">) => {
    try {
      const file = await convex.query(api.efactura.send.responseUrl, {
        invoiceId,
        uploadId,
      });
      if (!file) {
        return;
      }
      const response = await fetch(file.url);
      if (!response.ok) {
        throw new Error(`ANAF .zip: ${response.status}`);
      }
      saveFile(
        new Uint8Array(await response.arrayBuffer()),
        file.fileName,
        "application/zip",
      );
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };
}

/**
 * An invoice's way to ANAF from Devize: "Trimite la ANAF" once the firm is
 * connected to SPV, what the latest sending waits on, "Verifică acum" while
 * ANAF checks, ANAF's .zip and the sendings so far. In the rail's row of an
 * accepted invoice, only the answer and the sendings.
 */
export default function EfacturaSending({
  invoice,
  placement,
}: {
  invoice: Invoice;
  placement: "card" | "details";
}) {
  const t = useScopedI18n("spv.invoice");
  const te = useScopedI18n("invoices.efactura");
  const locale = useCurrentLocale();
  const run = useRun();
  const send = useMutation(api.efactura.send.send);
  const checkNow = useMutation(api.efactura.send.checkNow);
  const downloadResponse = useDownloadResponse(invoice._id);
  const sending = useQuery(api.efactura.send.forInvoice, {
    invoiceId: invoice._id,
  });
  const [busy, setBusy] = useState(false);
  const { efactura } = invoice;

  if (!sending) {
    return null;
  }
  const { connection, uploads, canSend } = sending;
  const connected = connection?.status === "active";
  const latest = uploads[0];
  const act = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    await run(action, success);
    setBusy(false);
  };

  const response = latest?.hasResponse && (
    <div className="grid gap-1">
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => downloadResponse(latest._id)}
        >
          <FileArchive aria-hidden />
          {t("response")}
        </Button>
      </div>
      {latest.status === "accepted" && latest.environment === "prod" && (
        <span className="text-meta text-ink-3">{t("responseHint")}</span>
      )}
    </div>
  );
  const history = uploads.length > 0 && (
    <details className="text-meta">
      <summary className="cursor-pointer text-ink-2 hover:text-ink">
        {t("history")} ({uploads.length})
      </summary>
      <ul className="m-0 mt-2 grid list-none gap-2 p-0">
        {uploads.map((upload) => (
          <li key={upload._id} className="grid gap-0.5">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <EfacturaPill
                status={pillStatus(upload.status)}
                environment={upload.environment}
              />
              <span className="tabular-nums text-ink-3">
                {formatDay(upload.createdAt, locale)},{" "}
                {formatTime(upload.createdAt, locale)}
              </span>
            </span>
            <span className="text-ink-3 [overflow-wrap:anywhere]">
              {[
                upload.source === "spv"
                  ? t("fromSpv")
                  : upload.requestedBy && t("by", { name: upload.requestedBy }),
                upload.uploadIndex &&
                  te("uploadIndex", { index: upload.uploadIndex }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {upload.hasResponse && upload._id !== latest?._id && (
              <button
                type="button"
                className="w-fit text-ink-2 underline underline-offset-2 hover:text-ink"
                onClick={() => downloadResponse(upload._id)}
              >
                {t("response")}
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );

  if (placement === "details") {
    return (
      <>
        {response}
        <div>
          <XmlButton invoice={invoice} primary={false} />
        </div>
        {history}
      </>
    );
  }

  const waiting =
    latest &&
    (latest.status === "processing" ||
      ((latest.status === "accepted" || latest.status === "rejected") &&
        latest.downloadId !== null &&
        !latest.hasResponse));
  // Accepted, the pill above says it all.
  const step =
    latest &&
    latest.status !== "accepted" &&
    [
      t(`steps.${latest.status}`),
      latest.reason && t(`reasons.${latest.reason}`),
      (latest.status === "uploading" || latest.status === "queued") &&
        latest.attempts > 1 &&
        t("attempt", { count: latest.attempts }),
    ]
      .filter(Boolean)
      .join(" ");
  const settled =
    efactura.status === "accepted" &&
    (efactura.environment ?? "prod") === "prod";

  return (
    <>
      {step && <p className="m-0 text-body text-ink-2">{step}</p>}
      {latest &&
        latest.environment !== "prod" &&
        latest.status === "accepted" && (
          <p className="m-0 text-meta text-ink-3">
            {t("notLegal", {
              environment: t(`environments.${latest.environment}`),
            })}
          </p>
        )}
      {connection && !connected && (
        <WarningNote role="alert">
          {t("connectionProblem")}{" "}
          <Link
            href="/settings/billing"
            className="text-ink underline underline-offset-2"
          >
            {te("settings")}
          </Link>
        </WarningNote>
      )}
      {!connected && efactura.status === "not_sent" && (
        <p className="m-0 text-body text-ink-2">{te("manual")}</p>
      )}
      {!connection && (
        <p className="m-0 text-meta text-ink-3">
          {t("connectHint")}{" "}
          <Link
            href="/settings/billing"
            className="text-ink underline underline-offset-2"
          >
            {t("connect")}
          </Link>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canSend && connection && (
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() =>
              act(() => send({ invoiceId: invoice._id }), t("sent"))
            }
          >
            <Send aria-hidden />
            {latest &&
            latest.environment === connection.environment &&
            (latest.status === "rejected" || latest.status === "failed")
              ? t("resend")
              : t(`sendTo.${connection.environment}`)}
          </Button>
        )}
        {waiting && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              act(() => checkNow({ invoiceId: invoice._id }), t("checking"))
            }
          >
            {t("checkNow")}
          </Button>
        )}
        {!settled && (
          <XmlButton
            invoice={invoice}
            primary={efactura.status === "not_sent" && !connected}
          />
        )}
      </div>
      {response}
      {history}
    </>
  );
}
