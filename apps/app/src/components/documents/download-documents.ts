import { api } from "@devize/backend/convex/_generated/api";
import { withdrawalDeadline } from "@devize/backend/convex/offers/consumer";
import type {
  DocumentKind,
  ExportOptions,
  OfferTermsInput,
} from "@devize/forms";
import type { ConvexReactClient } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { estimateCode, todayInput } from "@/lib/format";
import { type Estimate, exportData, fileName } from "./export-data";
import {
  type DocumentsFormat,
  fileTypes,
  pdfWriter,
  saveFile,
  xlsxWriter,
} from "./use-download-documents";

type FirmOffer = NonNullable<
  FunctionReturnType<typeof api.offers.offers.forEstimate>
>;

/**
 * The terms of the Ofertă the client has, or accepted, for the client's
 * Deviz: none once the link was declined, withdrawn or expired.
 */
function offerTerms(offer: FirmOffer | null): OfferTermsInput | null {
  if (
    !offer ||
    (offer.status !== "sent" &&
      offer.status !== "viewed" &&
      offer.status !== "accepted")
  ) {
    return null;
  }
  return {
    paymentSchedule: offer.paymentSchedule,
    consumer: offer.consumer,
    signature: offer.signature
      ? {
          ...offer.signature,
          withdrawalUntil: offer.consumer
            ? withdrawalDeadline(offer.signature.signedAt)
            : undefined,
        }
      : null,
    confirmation: offer.confirmation,
  };
}

/**
 * Makes a Deviz's documents into one file and downloads it: the work
 * behind useDownloadDocuments, which loads it on the first export.
 */
export async function downloadDocuments(
  convex: ConvexReactClient,
  estimate: Estimate,
  kinds: readonly DocumentKind[],
  options: Omit<ExportOptions, "date">,
  title: string,
  format: DocumentsFormat,
) {
  const [firm, client, forms, write] = await Promise.all([
    convex.query(api.accounts.organizations.get, {
      organizationId: estimate.organizationId,
    }),
    estimate.client
      ? convex.query(api.accounts.clients.get, {
          clientId: estimate.client._id,
        })
      : null,
    import("@devize/forms"),
    format === "xlsx" ? xlsxWriter() : pdfWriter(),
  ]);
  // The rooms and takeoffs, only for the Anexă · Antemăsurătoare.
  const takeoff = kinds.includes("AM")
    ? await convex.query(api.takeoffs.page.forExport, {
        estimateId: estimate._id,
      })
    : null;
  // The Ofertă's terms, only for the client's Deviz.
  const offer = kinds.includes("DEVIZ")
    ? await convex.query(api.offers.offers.forEstimate, {
        estimateId: estimate._id,
      })
    : null;
  const data = {
    ...exportData(estimate, firm, client),
    takeoff,
    offer: offerTerms(offer),
  };
  const documents = forms.buildDocuments(data, kinds, {
    ...options,
    date: todayInput(),
  });
  const code = estimateCode(estimate.number, estimate.revision);
  const bytes = await write(documents, `${code} · ${title}`, firm.name);
  saveFile(bytes, fileName(code, title, format), fileTypes[format]);
}
