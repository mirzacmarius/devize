import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internalMutation, mutation, query } from "../_generated/server";
import { createJob, failJob, finishJob, startJob, withUsage } from "../ai/jobs";
import { aiModel } from "../ai/models";
import { aiUsage } from "../ai/validators";
import { requireSuperAdmin } from "../lib/roles";
import { refreshDossierDrafts } from "../manufacturers/drafts";
import { logEvent } from "./journal";
import { pickDatasheet } from "./lib/datasheets";
import { demandFor } from "./priority";
import { sampleNorm } from "./validators";

async function dossierOf(
  ctx: MutationCtx,
  manufacturerId: Id<"manufacturers">,
) {
  return await ctx.db
    .query("agentDossiers")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturerId),
    )
    .first();
}

/**
 * Prepares a Producător's dossier: how much contractors reach for it now,
 * and a sample norm the agent writes from its first public data sheet. With
 * no data sheet, the dossier holds only the demand.
 */
export async function startDossier(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  fields: { createdBy: Id<"users">; userId?: Id<"users"> },
): Promise<Id<"agentDossiers">> {
  const existing = await dossierOf(ctx, manufacturer._id);
  if (existing?.status === "reading" && existing.aiJobId) {
    const job = await ctx.db.get("aiJobs", existing.aiJobId);
    if (job?.status === "queued" || job?.status === "running") {
      throw new ConvexError({ code: "already_running" });
    }
  }
  const now = Date.now();
  const demand = await demandFor(ctx, manufacturer, now);
  const datasheet = pickDatasheet(manufacturer.technicalDocs);
  const aiJobId = datasheet
    ? await createJob(ctx, {
        kind: "producer_sample_norm",
        model: aiModel(),
        manufacturerId: manufacturer._id,
        createdBy: fields.createdBy,
      })
    : undefined;
  const row = {
    manufacturerId: manufacturer._id,
    status: datasheet ? ("reading" as const) : ("no_datasheet" as const),
    aiJobId,
    datasheet,
    demand,
    updatedAt: now,
  };
  let dossierId: Id<"agentDossiers">;
  if (existing) {
    await ctx.db.replace("agentDossiers", existing._id, row);
    dossierId = existing._id;
  } else {
    dossierId = await ctx.db.insert("agentDossiers", row);
  }
  if (aiJobId) {
    await ctx.scheduler.runAfter(0, internal.producerAgent.dossierAi.write, {
      jobId: aiJobId,
    });
  }
  await logEvent(ctx, {
    kind: "dossier_started",
    manufacturer,
    userId: fields.userId,
    aiJobId,
    detail: datasheet?.title ?? "no_datasheet",
  });
  return dossierId;
}

/** Prepares, or prepares again, a Producător's dossier. Nothing is sent. */
export const prepare = mutation({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.id("agentDossiers"),
  handler: async (ctx, args) => {
    const admin = await requireSuperAdmin(ctx);
    const manufacturer = await ctx.db.get("manufacturers", args.manufacturerId);
    if (!manufacturer) {
      throw new ConvexError({ code: "not_found" });
    }
    return await startDossier(ctx, manufacturer, {
      createdBy: admin._id,
      userId: admin._id,
    });
  },
});

/** A Producător's dossier, as the admin page shows it. */
export const get = query({
  args: { manufacturerId: v.id("manufacturers") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const dossier = await ctx.db
      .query("agentDossiers")
      .withIndex("by_manufacturerId", (q) =>
        q.eq("manufacturerId", args.manufacturerId),
      )
      .first();
    if (!dossier) {
      return null;
    }
    const job = dossier.aiJobId
      ? await ctx.db.get("aiJobs", dossier.aiJobId)
      : null;
    return {
      ...dossier,
      job: job
        ? { status: job.status, error: job.error, costUsd: job.costUsd }
        : null,
    };
  },
});

/** Marks a sample norm job running and returns what the model needs. */
export const begin = internalMutation({
  args: { jobId: v.id("aiJobs") },
  returns: v.union(
    v.null(),
    v.object({
      model: v.string(),
      producer: v.string(),
      datasheet: v.object({ title: v.string(), url: v.string() }),
    }),
  ),
  handler: async (ctx, args) => {
    const job = await startJob(ctx, args.jobId);
    if (!job) {
      return null;
    }
    const dossier = await ctx.db
      .query("agentDossiers")
      .withIndex("by_aiJobId", (q) => q.eq("aiJobId", job._id))
      .first();
    const manufacturer = job.manufacturerId
      ? await ctx.db.get("manufacturers", job.manufacturerId)
      : null;
    if (!dossier?.datasheet || !manufacturer) {
      await failJob(ctx, job, "not_found");
      return null;
    }
    return {
      model: job.model ?? aiModel(),
      producer: manufacturer.displayName ?? manufacturer.name,
      datasheet: dossier.datasheet,
    };
  },
});

export const save = internalMutation({
  args: { jobId: v.id("aiJobs"), usage: aiUsage, norm: sampleNorm },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("aiJobs", args.jobId);
    if (!job) {
      return null;
    }
    if (job.status !== "running") {
      await ctx.db.patch("aiJobs", job._id, withUsage(job, args.usage));
      return null;
    }
    const dossier = await ctx.db
      .query("agentDossiers")
      .withIndex("by_aiJobId", (q) => q.eq("aiJobId", job._id))
      .first();
    if (!dossier) {
      await failJob(ctx, job, "not_found", args.usage);
      return null;
    }
    await ctx.db.patch("agentDossiers", dossier._id, {
      status: "ready",
      norm: args.norm,
      error: undefined,
      updatedAt: Date.now(),
    });
    await finishJob(ctx, job._id, { status: "succeeded", usage: args.usage });
    // The first email waiting for approval can now offer the sample norm.
    await refreshDossierDrafts(ctx, dossier.manufacturerId);
    return null;
  },
});

export const fail = internalMutation({
  args: { jobId: v.id("aiJobs"), error: v.string(), usage: aiUsage },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("aiJobs", args.jobId);
    if (!job) {
      return null;
    }
    if (job.status !== "queued" && job.status !== "running") {
      await ctx.db.patch("aiJobs", job._id, withUsage(job, args.usage));
      return null;
    }
    await failJob(ctx, job, args.error, args.usage);
    const dossier = await ctx.db
      .query("agentDossiers")
      .withIndex("by_aiJobId", (q) => q.eq("aiJobId", job._id))
      .first();
    if (dossier) {
      await ctx.db.patch("agentDossiers", dossier._id, {
        status: "failed",
        error: args.error.slice(0, 500),
        updatedAt: Date.now(),
      });
    }
    return null;
  },
});
