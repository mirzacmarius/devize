import type { Doc } from "../_generated/dataModel";

// What an invoice's `efactura` field says about it at ANAF, for the rules
// that hang on it: only a sending to ANAF's real system counts, and only
// while it is on its way or accepted. Rejected, failed, test and simulator
// sendings leave the invoice still to send.

type Efactura = Pick<Doc<"invoices">["efactura"], "status" | "environment">;
type UploadStatus = Doc<"efacturaUploads">["status"];

/** Whether ANAF's real system has the invoice, or may have it soon. */
export function atAnaf(efactura: Efactura): boolean {
  return (
    (efactura.environment ?? "prod") === "prod" &&
    (efactura.status === "uploading" ||
      efactura.status === "processing" ||
      efactura.status === "accepted")
  );
}

/** Whether the invoice still has to reach ANAF, as the deadline sees it. */
export function needsSending(efactura: Efactura): boolean {
  return !atAnaf(efactura);
}

/** Whether a sending is under way, wherever it goes. */
export function inFlight(efactura: Pick<Efactura, "status">): boolean {
  return efactura.status === "uploading" || efactura.status === "processing";
}

/** The invoice's state for a sending's. */
export function mirrorStatus(
  status: UploadStatus,
): Doc<"invoices">["efactura"]["status"] {
  return status === "queued" ? "uploading" : status;
}

/** ANAF refusing an invoice it already has, as after an upload whose answer was lost. */
export function isDuplicate(errors: readonly string[]): boolean {
  return errors.some((error) =>
    /duplicat|a mai fost (transmis|trimis|[iî]nc[aă]rcat)|deja (transmis|trimis|[iî]nc[aă]rcat)/i.test(
      error,
    ),
  );
}
