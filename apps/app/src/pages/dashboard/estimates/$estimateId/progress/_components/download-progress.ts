import { api } from "@devize/backend/convex/_generated/api";
import type { ReceptionData, StatementData } from "@devize/forms/progress";
import type { ConvexReactClient } from "convex/react";
import { fileName } from "@/components/documents/export-data";
import {
  type DocumentsFormat,
  fileTypes,
  pdfWriter,
  saveFile,
  xlsxWriter,
} from "@/components/documents/use-download-documents";
import { estimateCode, todayInput } from "@/lib/format";
import type { Reception, Statement, Works } from "./types";

// The work behind useDownloadProgress, which loads it on the first export.

async function parties(convex: ConvexReactClient, works: Works) {
  const [firm, client] = await Promise.all([
    convex.query(api.accounts.organizations.get, {
      organizationId: works.organizationId,
    }),
    works.clientId
      ? convex.query(api.accounts.clients.get, { clientId: works.clientId })
      : null,
  ]);
  return {
    firm: {
      name: firm.name,
      cui: firm.cui,
      tradeRegister: firm.tradeRegister,
      address: firm.address,
      county: firm.county,
      email: firm.email,
      phone: firm.phone,
    },
    client: client
      ? {
          name: client.name,
          cui: client.cui,
          address: client.address,
          email: client.email,
          phone: client.phone,
        }
      : works.client && { name: works.client.name },
  };
}

function estimateOf(works: Works) {
  return {
    number: works.number,
    revision: works.revision,
    title: works.title,
    siteAddress: works.siteAddress,
    county: works.county,
  };
}

/** A Situație de lucrări, with or without its Atașament, as a file. */
export async function downloadStatement(
  convex: ConvexReactClient,
  works: Works,
  statement: Statement,
  format: DocumentsFormat,
  withAttachment: boolean,
  title: string,
) {
  const [{ firm, client }, forms, write] = await Promise.all([
    parties(convex, works),
    import("@devize/forms/progress"),
    format === "xlsx" ? xlsxWriter() : pdfWriter(),
  ]);
  const data: StatementData = {
    estimate: estimateOf(works),
    statement: {
      number: statement.number,
      status: statement.status,
      periodStart: statement.periodStart,
      periodEnd: statement.periodEnd,
      date: statement.date,
      notes: statement.notes,
      markups: statement.markups,
      retention: statement.retention,
      approvedBy: statement.approvedBy,
      approvedAt: statement.approvedAt,
    },
    rows: statement.rows,
    firm,
    client,
    guarantee: statement.guarantee,
  };
  const documents = forms.statementDocuments(data, {
    attachment: withAttachment,
    date: todayInput(),
  });
  const code = estimateCode(works.number, works.revision);
  const bytes = await write(documents, `${code} · ${title}`, firm.name);
  saveFile(bytes, fileName(code, title, format), fileTypes[format]);
}

/** A Proces-verbal de recepție as a PDF. */
export async function downloadReception(
  convex: ConvexReactClient,
  works: Works,
  reception: Reception,
  value: number,
  completion: { number?: string; date: string } | null,
  title: string,
) {
  const [{ firm, client }, forms, write] = await Promise.all([
    parties(convex, works),
    import("@devize/forms/progress"),
    pdfWriter(),
  ]);
  const data: ReceptionData = {
    estimate: estimateOf(works),
    reception,
    firm,
    client,
    value,
    vatRate: works.markups.vat,
    completion,
  };
  const code = estimateCode(works.number, works.revision);
  const bytes = await write(
    [forms.receptionDocument(data)],
    `${code} · ${title}`,
    firm.name,
  );
  saveFile(bytes, fileName(code, title, "pdf"), fileTypes.pdf);
}
