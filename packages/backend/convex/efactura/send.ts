import { type Infer, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import {
  internalAction,
  internalMutation,
  mutation,
  query,
} from "../_generated/server";
import { codeOf } from "../invoices/helpers";
import { ublFor } from "../invoices/xml";
import { requireFirmDoc, requireMember } from "../lib/access";
import { appError } from "../lib/errors";
import { sha256Hex } from "../lib/sha256";
import { download, messageState, readArchive, upload } from "./anaf";
import {
  type Access,
  accessFor,
  afterRefusal,
  connectionOf,
} from "./connection";
import { inFlight, isDuplicate, mirrorStatus } from "./state";
import { efacturaEnvironment, uploadReason, uploadStatus } from "./validators";

// Sending an issued invoice to ANAF: upload its XML, ask ANAF how its check
// went, and keep ANAF's answer, the invoice with ANAF's signature or the list
// of its errors. Each step is a run of `run`, scheduled when it is due; a
// sending that waits keeps `nextRunAt`, and every 10 minutes `sweep` starts
// again the runs that should have happened and didn't.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// A run holds its sending this long; past it, `sweep` takes it back.
const LEASE_MS = 10 * MINUTE;
// What counts as overdue for `sweep`: a run scheduled for then has run.
const OVERDUE_MS = 5 * MINUTE;
// Uploads that didn't get through, tried again after these.
const UPLOAD_RETRIES_MS = [1, 5, 15, 60, 180].map((m) => m * MINUTE);
// ANAF usually checks an invoice within minutes; some days within hours.
const CHECK_DELAYS_MS = [1, 1, 2, 3, 5, 10, 20, 30, 60, 120, 240, 360].map(
  (m) => m * MINUTE,
);
// After a week without an answer, the sending stops; SPV can still be
// searched (sync.ts).
const MAX_PROCESSING_MS = 7 * DAY;
// ANAF's daily limits reset overnight.
const LIMIT_WAIT_MS = 6 * HOUR;
// A renewal under way, or ANAF's sign-in out of reach.
const ACCESS_WAIT_MS = MINUTE;
// ANAF lets a .zip be downloaded 10 times a day.
const MAX_DOWNLOADS = 3;
// How many invoices "send all" queues at once, a few seconds apart.
const MAX_BATCH = 25;
const BATCH_GAP_MS = 3 * SECOND;

type Upload = Doc<"efacturaUploads">;
type Reason = Infer<typeof uploadReason>;

/** The firm's sendings of an invoice, newest first. */
async function uploadsOf(
  ctx: { db: QueryCtx["db"] },
  invoiceId: Id<"invoices">,
  count = 20,
) {
  return await ctx.db
    .query("efacturaUploads")
    .withIndex("by_invoiceId", (q) => q.eq("invoiceId", invoiceId))
    .order("desc")
    .take(count);
}

/** Puts a sending's state on its invoice, when it is the invoice's latest. */
export async function mirror(ctx: MutationCtx, upload: Upload): Promise<void> {
  const invoice = await ctx.db.get("invoices", upload.invoiceId);
  if (!invoice) {
    return;
  }
  const [latest] = await uploadsOf(ctx, upload.invoiceId, 1);
  if (latest?._id !== upload._id) {
    return;
  }
  await ctx.db.patch("invoices", invoice._id, {
    efactura: {
      status: mirrorStatus(upload.status),
      environment: upload.environment,
      deadline: invoice.efactura.deadline,
      uploadIndex: upload.uploadIndex,
      downloadId: upload.downloadId,
      uploadedAt: upload.uploadedAt,
      checkedAt: upload.finishedAt ?? upload.uploadedAt,
      errors: upload.errors,
    },
    updatedAt: Date.now(),
  });
}

/** Starts a sending of an invoice to the environment the firm is connected to. */
async function queue(
  ctx: MutationCtx,
  invoice: Doc<"invoices">,
  environment: Upload["environment"],
  userId: Id<"users">,
  delayMs = 0,
): Promise<Id<"efacturaUploads">> {
  const now = Date.now();
  const at = now + delayMs;
  const uploadId = await ctx.db.insert("efacturaUploads", {
    organizationId: invoice.organizationId,
    invoiceId: invoice._id,
    environment,
    source: "devize",
    status: "queued",
    attempts: 0,
    checks: 0,
    nextRunAt: at,
    requestedBy: userId,
    updatedAt: now,
  });
  const upload = await ctx.db.get("efacturaUploads", uploadId);
  if (upload) {
    await mirror(ctx, upload);
  }
  await ctx.scheduler.runAfter(delayMs, internal.efactura.send.run, {
    uploadId,
    at,
  });
  return uploadId;
}

/** Whether an invoice may be sent now to `environment`. */
function sendable(
  invoice: Doc<"invoices">,
  environment: Upload["environment"],
): boolean {
  if (invoice.status !== "issued" && invoice.status !== "paid") {
    return false;
  }
  if (inFlight(invoice.efactura)) {
    return false;
  }
  // Accepted there already: once is all ANAF takes.
  return !(
    invoice.efactura.status === "accepted" &&
    (invoice.efactura.environment ?? "prod") === environment
  );
}

/** The firm's working connection, or the error the page shows. */
async function activeConnection(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
) {
  const connection = await connectionOf(ctx, organizationId);
  if (!connection) {
    throw appError("invalid", "efacturaConnection");
  }
  if (connection.status !== "active") {
    throw appError("locked", "efacturaConnection");
  }
  return connection;
}

/**
 * "Trimite la ANAF" on an issued invoice: uploads it to the environment the
 * firm is connected to. Again after a rejection or a failure, too.
 */
export const send = mutation({
  args: { invoiceId: v.id("invoices") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { doc: invoice, userId } = await requireFirmDoc(
      ctx,
      "invoices",
      args.invoiceId,
    );
    const connection = await activeConnection(ctx, invoice.organizationId);
    if (!sendable(invoice, connection.environment)) {
      throw appError("locked", "invoice");
    }
    await queue(ctx, invoice, connection.environment, userId);
    return null;
  },
});

/**
 * "Trimite la ANAF" on the list: every issued invoice not yet accepted
 * there, oldest deadline first, up to 25 at a time. Returns how many.
 */
export const sendAll = mutation({
  args: { organizationId: v.id("organizations") },
  returns: v.number(),
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.organizationId);
    const connection = await activeConnection(ctx, args.organizationId);
    const latest = (status: "issued" | "paid", count: number) =>
      ctx.db
        .query("invoices")
        .withIndex("by_organizationId_and_status_and_updatedAt", (q) =>
          q.eq("organizationId", args.organizationId).eq("status", status),
        )
        .order("desc")
        .take(count);
    const [issued, paid] = await Promise.all([
      latest("issued", 500),
      latest("paid", 200),
    ]);
    const due = [...issued, ...paid]
      .filter(
        (invoice) =>
          sendable(invoice, connection.environment) &&
          // A rejected or failed one waits for someone to read why.
          (invoice.efactura.status === "not_sent" ||
            (invoice.efactura.environment ?? "prod") !==
              connection.environment),
      )
      .sort((a, b) => a.efactura.deadline.localeCompare(b.efactura.deadline))
      .slice(0, MAX_BATCH);
    for (const [index, invoice] of due.entries()) {
      await queue(
        ctx,
        invoice,
        connection.environment,
        userId,
        index * BATCH_GAP_MS,
      );
    }
    return due.length;
  },
});

/**
 * "Verifică acum": asks ANAF at once about a sending that waits, or tries
 * again to download its answer.
 */
export const checkNow = mutation({
  args: { invoiceId: v.id("invoices") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { doc: invoice } = await requireFirmDoc(
      ctx,
      "invoices",
      args.invoiceId,
    );
    const [upload] = await uploadsOf(ctx, invoice._id, 1);
    const waiting =
      upload &&
      (upload.status === "processing" ||
        ((upload.status === "accepted" || upload.status === "rejected") &&
          upload.downloadId !== undefined &&
          upload.responseStorageId === undefined));
    if (!upload || !waiting) {
      throw appError("locked", "invoice");
    }
    // A run under way holds the sending: leave it be.
    if ((upload.nextRunAt ?? 0) > Date.now() + LEASE_MS - MINUTE) {
      throw appError("rate_limited", "efactura");
    }
    const at = Date.now();
    await ctx.db.patch("efacturaUploads", upload._id, {
      nextRunAt: at,
      downloads: upload.responseStorageId === undefined ? 0 : upload.downloads,
      updatedAt: at,
    });
    await ctx.scheduler.runAfter(0, internal.efactura.send.run, {
      uploadId: upload._id,
      at,
    });
    return null;
  },
});

const uploadRow = v.object({
  _id: v.id("efacturaUploads"),
  environment: efacturaEnvironment,
  source: v.union(v.literal("devize"), v.literal("spv")),
  status: uploadStatus,
  uploadIndex: v.union(v.string(), v.null()),
  downloadId: v.union(v.string(), v.null()),
  errors: v.array(v.string()),
  reason: v.union(uploadReason, v.null()),
  attempts: v.number(),
  checks: v.number(),
  nextRunAt: v.union(v.number(), v.null()),
  hasResponse: v.boolean(),
  requestedBy: v.union(v.string(), v.null()),
  createdAt: v.number(),
  uploadedAt: v.union(v.number(), v.null()),
  finishedAt: v.union(v.number(), v.null()),
});

/** An invoice's sendings, newest first, and whether it can be sent now. */
export const forInvoice = query({
  args: { invoiceId: v.id("invoices") },
  returns: v.object({
    connection: v.union(
      v.object({
        environment: efacturaEnvironment,
        status: v.union(
          v.literal("active"),
          v.literal("expired"),
          v.literal("no_access"),
        ),
      }),
      v.null(),
    ),
    canSend: v.boolean(),
    uploads: v.array(uploadRow),
  }),
  handler: async (ctx, args) => {
    const { doc: invoice } = await requireFirmDoc(
      ctx,
      "invoices",
      args.invoiceId,
    );
    const connection = await connectionOf(ctx, invoice.organizationId);
    const uploads = await uploadsOf(ctx, invoice._id);
    const names = new Map<string, string | null>();
    for (const upload of uploads) {
      if (upload.requestedBy && !names.has(upload.requestedBy)) {
        const person = await ctx.db.get("users", upload.requestedBy);
        names.set(upload.requestedBy, person?.name ?? person?.email ?? null);
      }
    }
    return {
      connection: connection && {
        environment: connection.environment,
        status: connection.status,
      },
      canSend:
        connection?.status === "active" &&
        sendable(invoice, connection.environment),
      uploads: uploads.map((upload) => ({
        _id: upload._id,
        environment: upload.environment,
        source: upload.source,
        status: upload.status,
        uploadIndex: upload.uploadIndex ?? null,
        downloadId: upload.downloadId ?? null,
        errors: upload.errors ?? [],
        reason: upload.reason ?? null,
        attempts: upload.attempts,
        checks: upload.checks,
        nextRunAt: upload.nextRunAt ?? null,
        hasResponse: upload.responseStorageId !== undefined,
        requestedBy: upload.requestedBy
          ? (names.get(upload.requestedBy) ?? null)
          : null,
        createdAt: upload._creationTime,
        uploadedAt: upload.uploadedAt ?? null,
        finishedAt: upload.finishedAt ?? null,
      })),
    };
  },
});

/**
 * The address of ANAF's .zip for a sending of the invoice: the invoice with
 * ANAF's signature, which is the invoice in law, or the list of its errors.
 */
export const responseUrl = query({
  args: {
    invoiceId: v.id("invoices"),
    uploadId: v.id("efacturaUploads"),
  },
  returns: v.union(
    v.object({ url: v.string(), fileName: v.string() }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const { doc: invoice } = await requireFirmDoc(
      ctx,
      "invoices",
      args.invoiceId,
    );
    const upload = await ctx.db.get("efacturaUploads", args.uploadId);
    if (
      !upload ||
      upload.invoiceId !== invoice._id ||
      !upload.responseStorageId
    ) {
      return null;
    }
    const url = await ctx.storage.getUrl(upload.responseStorageId);
    const code = codeOf(invoice) ?? "factura";
    return url
      ? {
          url,
          fileName: `ANAF-${code}-${upload.uploadIndex ?? upload.downloadId ?? "raspuns"}.zip`,
        }
      : null;
  },
});

const patchFields = v.object({
  status: v.optional(uploadStatus),
  uploadIndex: v.optional(v.string()),
  downloadId: v.optional(v.string()),
  attempts: v.optional(v.number()),
  checks: v.optional(v.number()),
  downloads: v.optional(v.number()),
  errors: v.optional(v.array(v.string())),
  reason: v.optional(v.union(uploadReason, v.null())),
  responseStorageId: v.optional(v.id("_storage")),
  xmlSha256: v.optional(v.string()),
  uploadedAt: v.optional(v.number()),
  finishedAt: v.optional(v.number()),
});

/**
 * Records a step of a sending and when the next is due (`nextRunAt`, null
 * when none is), schedules it, and mirrors the sending on its invoice.
 */
export const update = internalMutation({
  args: {
    uploadId: v.id("efacturaUploads"),
    fields: patchFields,
    nextRunAt: v.union(v.number(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const upload = await ctx.db.get("efacturaUploads", args.uploadId);
    if (!upload) {
      return null;
    }
    const { reason, ...fields } = args.fields;
    await ctx.db.patch("efacturaUploads", upload._id, {
      ...fields,
      ...(reason !== undefined ? { reason: reason ?? undefined } : {}),
      nextRunAt: args.nextRunAt ?? undefined,
      updatedAt: Date.now(),
    });
    if (args.nextRunAt !== null) {
      await ctx.scheduler.runAt(
        Math.max(args.nextRunAt, Date.now()),
        internal.efactura.send.run,
        { uploadId: upload._id, at: args.nextRunAt },
      );
    }
    const updated = await ctx.db.get("efacturaUploads", upload._id);
    if (!updated) {
      return null;
    }
    await mirror(ctx, updated);
    if (
      args.fields.errors &&
      updated.status === "rejected" &&
      isDuplicate(args.fields.errors)
    ) {
      // ANAF has the invoice from an earlier upload whose answer was lost:
      // SPV says which (sync.ts).
      await ctx.scheduler.runAfter(0, internal.efactura.sync.run, {
        organizationId: updated.organizationId,
        days: 30,
      });
    }
    return null;
  },
});

const job = v.object({
  phase: v.union(
    v.literal("upload"),
    v.literal("check"),
    v.literal("download"),
  ),
  organizationId: v.id("organizations"),
  environment: efacturaEnvironment,
  status: uploadStatus,
  attempts: v.number(),
  checks: v.number(),
  downloads: v.number(),
  uploadIndex: v.optional(v.string()),
  downloadId: v.optional(v.string()),
  uploadedAt: v.optional(v.number()),
  errors: v.array(v.string()),
  // For an upload: the XML and the seller's CUI it goes under.
  xml: v.optional(v.string()),
  cif: v.optional(v.string()),
});

/**
 * Takes the sending for one run, if it is the run that was scheduled (`at`):
 * what the run needs, with the sending held for 10 minutes meanwhile.
 */
export const claim = internalMutation({
  args: { uploadId: v.id("efacturaUploads"), at: v.number() },
  returns: v.union(job, v.null()),
  handler: async (ctx, args) => {
    const upload = await ctx.db.get("efacturaUploads", args.uploadId);
    if (!upload || upload.nextRunAt !== args.at) {
      return null;
    }
    const phase =
      upload.status === "queued" || upload.status === "uploading"
        ? ("upload" as const)
        : upload.status === "processing"
          ? ("check" as const)
          : upload.downloadId !== undefined &&
              upload.responseStorageId === undefined
            ? ("download" as const)
            : null;
    if (phase === null) {
      await ctx.db.patch("efacturaUploads", upload._id, {
        nextRunAt: undefined,
      });
      return null;
    }
    const invoice = await ctx.db.get("invoices", upload.invoiceId);
    if (!invoice) {
      return null;
    }
    // Cancelled since it was queued (only a test sending allows that).
    if (
      phase === "upload" &&
      invoice.status !== "issued" &&
      invoice.status !== "paid"
    ) {
      await ctx.db.patch("efacturaUploads", upload._id, {
        status: "failed",
        nextRunAt: undefined,
        finishedAt: Date.now(),
      });
      return null;
    }
    await ctx.db.patch("efacturaUploads", upload._id, {
      nextRunAt: Date.now() + LEASE_MS,
    });
    return {
      phase,
      organizationId: upload.organizationId,
      environment: upload.environment,
      status: upload.status,
      attempts: upload.attempts,
      checks: upload.checks,
      downloads: upload.downloads ?? 0,
      uploadIndex: upload.uploadIndex,
      downloadId: upload.downloadId,
      uploadedAt: upload.uploadedAt,
      errors: upload.errors ?? [],
      ...(phase === "upload"
        ? { xml: await ublFor(ctx, invoice), cif: invoice.seller.cui }
        : {}),
    };
  },
});

type Job = Infer<typeof job>;
type Step = {
  fields: Infer<typeof patchFields>;
  nextRunAt: number | null;
};

/** Why a run can't speak to ANAF for the firm, as a sending's reason. */
function accessReason(
  access: Exclude<Access, { kind: "ok" | "wait" }>,
): Reason {
  return access.kind;
}

/** One step of a sending: upload, ask, or download, as the sending stands. */
export const run = internalAction({
  args: { uploadId: v.id("efacturaUploads"), at: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const work = await ctx.runMutation(internal.efactura.send.claim, args);
    if (!work) {
      return null;
    }
    const step = await stepFor(ctx, args.uploadId, work);
    await ctx.runMutation(internal.efactura.send.update, {
      uploadId: args.uploadId,
      fields: step.fields,
      nextRunAt: step.nextRunAt,
    });
    return null;
  },
});

async function stepFor(
  ctx: ActionCtx,
  uploadId: Id<"efacturaUploads">,
  work: Job,
): Promise<Step> {
  const now = Date.now();
  let access = await accessFor(ctx, work.organizationId);
  if (access.kind === "wait") {
    return { fields: {}, nextRunAt: now + ACCESS_WAIT_MS };
  }
  if (access.kind !== "ok") {
    const reason = accessReason(access);
    // An upload can't start; a sending at ANAF waits for the firm to
    // connect again, until its week runs out.
    return work.phase === "upload"
      ? {
          fields: { status: "failed", reason, finishedAt: now },
          nextRunAt: null,
        }
      : waitOrGiveUp(work, now, reason, LIMIT_WAIT_MS);
  }
  if (access.environment !== work.environment) {
    return {
      fields: { status: "failed", reason: "environment", finishedAt: now },
      nextRunAt: null,
    };
  }
  for (let round = 0; round < 2; round++) {
    const step =
      work.phase === "upload"
        ? await uploadStep(work, access.token, now)
        : work.phase === "check"
          ? await checkStep(ctx, uploadId, work, access.token, now)
          : await downloadStep(ctx, work, access.token, work.status);
    if (step !== "unauthorized") {
      return step;
    }
    // ANAF refused the token before its time: renew it once and try again.
    if (round === 0 && (await afterRefusal(ctx, access.connectionId))) {
      const renewed = await accessFor(ctx, work.organizationId);
      if (renewed.kind === "ok") {
        access = renewed;
        continue;
      }
    }
    await ctx.runMutation(internal.efactura.connection.record, {
      connectionId: access.connectionId,
      status: "expired",
    });
    return work.phase === "upload"
      ? {
          fields: { status: "failed", reason: "expired", finishedAt: now },
          nextRunAt: null,
        }
      : waitOrGiveUp(work, now, "expired", LIMIT_WAIT_MS);
  }
  return { fields: {}, nextRunAt: now + ACCESS_WAIT_MS };
}

/** A sending at ANAF that can't be asked about now: later, or never after a week. */
function waitOrGiveUp(
  work: Job,
  now: number,
  reason: Reason,
  waitMs: number,
): Step {
  if (
    work.phase === "check" &&
    now - (work.uploadedAt ?? now) > MAX_PROCESSING_MS
  ) {
    return {
      fields: { status: "failed", reason: "timeout", finishedAt: now },
      nextRunAt: null,
    };
  }
  if (work.phase === "download" && work.downloads >= MAX_DOWNLOADS) {
    return { fields: { reason }, nextRunAt: null };
  }
  return {
    fields: {
      reason,
      ...(work.phase === "download" ? { downloads: work.downloads + 1 } : {}),
    },
    nextRunAt: now + waitMs,
  };
}

async function uploadStep(
  work: Job,
  token: string,
  now: number,
): Promise<Step | "unauthorized"> {
  if (!work.xml || !work.cif) {
    return {
      fields: { status: "failed", reason: "cui", finishedAt: now },
      nextRunAt: null,
    };
  }
  const result = await upload(work.environment, token, work.cif, work.xml);
  const attempts = work.attempts + 1;
  switch (result.kind) {
    case "ok":
      return {
        fields: {
          status: "processing",
          uploadIndex: result.value.uploadIndex,
          xmlSha256: sha256Hex(work.xml),
          uploadedAt: now,
          attempts,
          checks: 0,
          reason: null,
        },
        nextRunAt: now + (CHECK_DELAYS_MS[0] ?? MINUTE),
      };
    case "unauthorized":
      return "unauthorized";
    case "no_access":
      return {
        fields: {
          status: "failed",
          reason: "no_access",
          errors: [result.message],
          attempts,
          finishedAt: now,
        },
        nextRunAt: null,
      };
    case "limit":
      return {
        fields: { status: "uploading", reason: "limit", attempts },
        nextRunAt: now + LIMIT_WAIT_MS,
      };
    case "unavailable": {
      const delay = UPLOAD_RETRIES_MS[attempts - 1];
      if (delay === undefined) {
        return {
          fields: {
            status: "failed",
            reason: "unavailable",
            attempts,
            finishedAt: now,
          },
          nextRunAt: null,
        };
      }
      return {
        fields: { status: "uploading", reason: "unavailable", attempts },
        nextRunAt: now + delay,
      };
    }
    case "error":
      // ANAF turned the XML away at the door, with its reasons.
      return {
        fields: {
          status: "rejected",
          errors: result.errors,
          attempts,
          reason: null,
          finishedAt: now,
        },
        nextRunAt: null,
      };
  }
}

async function checkStep(
  ctx: ActionCtx,
  uploadId: Id<"efacturaUploads">,
  work: Job,
  token: string,
  now: number,
): Promise<Step | "unauthorized"> {
  if (!work.uploadIndex) {
    return {
      fields: { status: "failed", reason: "unavailable", finishedAt: now },
      nextRunAt: null,
    };
  }
  const result = await messageState(work.environment, token, work.uploadIndex);
  const checks = work.checks + 1;
  switch (result.kind) {
    case "unauthorized":
      return "unauthorized";
    case "no_access":
      return waitOrGiveUp({ ...work, checks }, now, "no_access", LIMIT_WAIT_MS);
    case "limit":
      return waitOrGiveUp({ ...work, checks }, now, "limit", LIMIT_WAIT_MS);
    case "unavailable":
      return waitOrGiveUp(
        { ...work, checks },
        now,
        "unavailable",
        CHECK_DELAYS_MS[Math.min(checks, CHECK_DELAYS_MS.length - 1)] ?? HOUR,
      );
    case "error":
      return {
        fields: {
          status: "failed",
          errors: result.errors,
          checks,
          finishedAt: now,
        },
        nextRunAt: null,
      };
    case "ok":
      break;
  }
  const state = result.value;
  if (state.state === "processing") {
    if (now - (work.uploadedAt ?? now) > MAX_PROCESSING_MS) {
      return {
        fields: {
          status: "failed",
          reason: "timeout",
          checks,
          finishedAt: now,
        },
        nextRunAt: null,
      };
    }
    return {
      fields: { checks, reason: null },
      nextRunAt:
        now +
        (CHECK_DELAYS_MS[Math.min(checks, CHECK_DELAYS_MS.length - 1)] ?? HOUR),
    };
  }
  if (state.state === "invalid_xml") {
    return {
      fields: {
        status: "rejected",
        errors: state.errors,
        checks,
        reason: null,
        finishedAt: now,
      },
      nextRunAt: null,
    };
  }
  const status = state.state === "ok" ? "accepted" : "rejected";
  const fields: Step["fields"] = {
    status,
    downloadId: state.downloadId,
    checks,
    reason: null,
    finishedAt: now,
    ...(state.state === "nok" && state.errors.length > 0
      ? { errors: state.errors }
      : {}),
  };
  if (!state.downloadId) {
    return { fields, nextRunAt: null };
  }
  // The answer is ready: record the verdict, then fetch ANAF's .zip. Should
  // the run stop midway, the sending is due again once its lease is over.
  await ctx.runMutation(internal.efactura.send.update, {
    uploadId,
    fields,
    nextRunAt: now + LEASE_MS,
  });
  const fetched = await downloadStep(
    ctx,
    { ...work, downloadId: state.downloadId, phase: "download" },
    token,
    status,
  );
  if (fetched === "unauthorized") {
    return { fields: {}, nextRunAt: now + ACCESS_WAIT_MS };
  }
  return fetched;
}

async function downloadStep(
  ctx: ActionCtx,
  work: Job,
  token: string,
  status: Upload["status"],
): Promise<Step | "unauthorized"> {
  const now = Date.now();
  if (!work.downloadId) {
    return { fields: {}, nextRunAt: null };
  }
  const result = await download(work.environment, token, work.downloadId);
  const downloads = work.downloads + 1;
  switch (result.kind) {
    case "unauthorized":
      return "unauthorized";
    case "ok":
      break;
    case "limit":
      return {
        fields: { downloads, reason: "limit" },
        nextRunAt: downloads < MAX_DOWNLOADS ? now + LIMIT_WAIT_MS : null,
      };
    default:
      return {
        fields: {
          downloads,
          ...(result.kind === "unavailable"
            ? { reason: "unavailable" as const }
            : { errors: [...work.errors, result.message] }),
        },
        nextRunAt:
          downloads < MAX_DOWNLOADS
            ? now + (UPLOAD_RETRIES_MS[downloads - 1] ?? HOUR)
            : null,
      };
  }
  const archive = readArchive(result.value);
  const responseStorageId = await ctx.storage.store(
    new Blob([new Uint8Array(result.value)], { type: "application/zip" }),
  );
  return {
    fields: {
      responseStorageId,
      downloads,
      reason: null,
      ...(status === "rejected" && archive && archive.errors.length > 0
        ? { errors: archive.errors }
        : {}),
    },
    nextRunAt: null,
  };
}

/**
 * Every 10 minutes: the sendings whose run was due minutes ago and didn't
 * happen, as when a run failed midway, start again.
 */
export const sweep = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    for (const status of [
      "queued",
      "uploading",
      "processing",
      "accepted",
      "rejected",
    ] as const) {
      const overdue = await ctx.db
        .query("efacturaUploads")
        .withIndex("by_status_and_nextRunAt", (q) =>
          q.eq("status", status).lt("nextRunAt", now - OVERDUE_MS),
        )
        .take(50);
      for (const [index, upload] of overdue.entries()) {
        const at = now + index * SECOND;
        await ctx.db.patch("efacturaUploads", upload._id, { nextRunAt: at });
        await ctx.scheduler.runAt(at, internal.efactura.send.run, {
          uploadId: upload._id,
          at,
        });
      }
    }
    return null;
  },
});

/**
 * Deletes the next batch of a deleted firm's sendings, with ANAF's .zip
 * files, its connection and its unfinished sign-ins; returns how many rows
 * went, 0 once none is left.
 */
export async function deleteFirmEfactura(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  limit: number,
): Promise<number> {
  let deleted = 0;
  const connection = await connectionOf(ctx, organizationId);
  if (connection) {
    await ctx.db.delete("efacturaConnections", connection._id);
    deleted++;
  }
  const uploads = await ctx.db
    .query("efacturaUploads")
    .withIndex("by_organizationId_and_uploadIndex", (q) =>
      q.eq("organizationId", organizationId),
    )
    .take(Math.min(limit, 100));
  for (const upload of uploads) {
    if (upload.responseStorageId) {
      await ctx.storage.delete(upload.responseStorageId);
    }
    await ctx.db.delete("efacturaUploads", upload._id);
    deleted++;
  }
  return deleted;
}
