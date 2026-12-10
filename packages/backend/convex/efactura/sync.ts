import { v } from "convex/values";
import { internal } from "../_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
} from "../_generated/server";
import { requireMember } from "../lib/access";
import { appError } from "../lib/errors";
import { download, listMessages, readArchive, type SpvMessage } from "./anaf";
import { accessFor, afterRefusal, connectionOf } from "./connection";
import { mirror } from "./send";
import { efacturaEnvironment } from "./validators";

// Invoices ANAF has that Devize doesn't know it sent: the ones the firm
// downloaded from Devize and uploaded in SPV by hand before connecting, and
// one uploaded twice when the answer to the first upload was lost. SPV lists
// the firm's sent invoices of the last 60 days; each one Devize has no
// sending for is downloaded once and matched by its number and date.

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
// SPV keeps messages 60 days.
const MAX_DAYS = 60;
const MAX_PAGES = 10;
// ANAF allows a few downloads a day for each invoice: a run takes this many.
const MAX_DOWNLOADS = 20;
// Between two searches asked for from the page.
const MIN_GAP_MS = 10 * MINUTE;

/** "Caută în SPV": looks for the firm's invoices uploaded by hand. */
export const syncNow = mutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireMember(ctx, args.organizationId);
    const connection = await connectionOf(ctx, args.organizationId);
    if (!connection) {
      throw appError("invalid", "efacturaConnection");
    }
    if (connection.status !== "active") {
      throw appError("locked", "efacturaConnection");
    }
    const now = Date.now();
    if ((connection.syncedAt ?? 0) > now - MIN_GAP_MS) {
      throw appError("rate_limited", "efactura");
    }
    await ctx.db.patch("efacturaConnections", connection._id, {
      syncedAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.efactura.sync.run, {
      organizationId: args.organizationId,
      days: MAX_DAYS,
    });
    return null;
  },
});

/** Which of these uploads Devize already has a sending for. */
export const known = internalQuery({
  args: {
    organizationId: v.id("organizations"),
    uploadIndexes: v.array(v.string()),
  },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const found: string[] = [];
    for (const uploadIndex of args.uploadIndexes) {
      const row = await ctx.db
        .query("efacturaUploads")
        .withIndex("by_organizationId_and_uploadIndex", (q) =>
          q
            .eq("organizationId", args.organizationId)
            .eq("uploadIndex", uploadIndex),
        )
        .first();
      if (row) {
        found.push(uploadIndex);
      }
    }
    return found;
  },
});

/** "DVZ-0017" as its series and number; the series may hold dashes. */
export function splitCode(
  code: string,
): { series: string; number: number } | null {
  const at = code.lastIndexOf("-");
  if (at <= 0) {
    return null;
  }
  const number = Number(code.slice(at + 1));
  return Number.isInteger(number) && number > 0
    ? { series: code.slice(0, at), number }
    : null;
}

/**
 * Records an invoice SPV has as accepted, when its number and date are one
 * of the firm's issued invoices: the sending's id, or null.
 */
export const match = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    environment: efacturaEnvironment,
    uploadIndex: v.string(),
    downloadId: v.string(),
    invoiceCode: v.string(),
    issueDate: v.string(),
  },
  returns: v.union(v.id("efacturaUploads"), v.null()),
  handler: async (ctx, args) => {
    const parts = splitCode(args.invoiceCode);
    if (!parts) {
      return null;
    }
    const invoice = await ctx.db
      .query("invoices")
      .withIndex("by_organizationId_and_series_and_number", (q) =>
        q
          .eq("organizationId", args.organizationId)
          .eq("series", parts.series)
          .eq("number", parts.number),
      )
      .first();
    if (
      !invoice ||
      invoice.status === "draft" ||
      invoice.issueDate !== args.issueDate
    ) {
      return null;
    }
    const already = await ctx.db
      .query("efacturaUploads")
      .withIndex("by_organizationId_and_uploadIndex", (q) =>
        q
          .eq("organizationId", args.organizationId)
          .eq("uploadIndex", args.uploadIndex),
      )
      .first();
    if (already) {
      return null;
    }
    const now = Date.now();
    const uploadId = await ctx.db.insert("efacturaUploads", {
      organizationId: args.organizationId,
      invoiceId: invoice._id,
      environment: args.environment,
      source: "spv",
      status: "accepted",
      uploadIndex: args.uploadIndex,
      downloadId: args.downloadId,
      attempts: 0,
      checks: 0,
      finishedAt: now,
      updatedAt: now,
    });
    const upload = await ctx.db.get("efacturaUploads", uploadId);
    if (upload) {
      await mirror(ctx, upload);
    }
    return uploadId;
  },
});

/** Keeps ANAF's .zip on a sending found in SPV. */
export const attach = internalMutation({
  args: {
    uploadId: v.id("efacturaUploads"),
    storageId: v.id("_storage"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const upload = await ctx.db.get("efacturaUploads", args.uploadId);
    if (!upload || upload.responseStorageId) {
      await ctx.storage.delete(args.storageId);
      return null;
    }
    await ctx.db.patch("efacturaUploads", upload._id, {
      responseStorageId: args.storageId,
      downloads: 1,
    });
    return null;
  },
});

export const finished = internalMutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const connection = await connectionOf(ctx, args.organizationId);
    if (connection) {
      await ctx.db.patch("efacturaConnections", connection._id, {
        syncedAt: Date.now(),
      });
    }
    return null;
  },
});

/** Looks in SPV for the firm's sent invoices of the last `days` days. */
export const run = internalAction({
  args: { organizationId: v.id("organizations"), days: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    let access = await accessFor(ctx, args.organizationId);
    if (access.kind !== "ok") {
      return null;
    }
    const now = Date.now();
    const window = {
      start: now - Math.min(Math.max(args.days, 1), MAX_DAYS) * DAY,
      end: now,
    };
    const sent: SpvMessage[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      let result = await listMessages(
        access.environment,
        access.token,
        access.cui,
        window,
        page,
        "T",
      );
      if (
        result.kind === "unauthorized" &&
        (await afterRefusal(ctx, access.connectionId))
      ) {
        const renewed = await accessFor(ctx, args.organizationId);
        if (renewed.kind !== "ok") {
          return null;
        }
        access = renewed;
        result = await listMessages(
          access.environment,
          access.token,
          access.cui,
          window,
          page,
          "T",
        );
      }
      if (result.kind !== "ok") {
        break;
      }
      sent.push(
        ...result.value.messages.filter(
          (message) => message.type === "sent" && message.uploadIndex,
        ),
      );
      if (page >= result.value.pages) {
        break;
      }
    }
    const known = new Set(
      await ctx.runQuery(internal.efactura.sync.known, {
        organizationId: args.organizationId,
        uploadIndexes: sent.map((message) => message.uploadIndex),
      }),
    );
    const unknown = sent
      .filter((message) => !known.has(message.uploadIndex))
      .slice(0, MAX_DOWNLOADS);
    for (const message of unknown) {
      const zip = await download(access.environment, access.token, message.id);
      if (zip.kind !== "ok") {
        continue;
      }
      const archive = readArchive(zip.value);
      if (!archive?.invoiceCode || !archive.issueDate) {
        continue;
      }
      const uploadId = await ctx.runMutation(internal.efactura.sync.match, {
        organizationId: args.organizationId,
        environment: access.environment,
        uploadIndex: message.uploadIndex,
        downloadId: message.id,
        invoiceCode: archive.invoiceCode,
        issueDate: archive.issueDate,
      });
      if (uploadId) {
        const storageId = await ctx.storage.store(
          new Blob([new Uint8Array(zip.value)], { type: "application/zip" }),
        );
        await ctx.runMutation(internal.efactura.sync.attach, {
          uploadId,
          storageId,
        });
      }
    }
    await ctx.runMutation(internal.efactura.sync.finished, {
      organizationId: args.organizationId,
    });
    return null;
  },
});
