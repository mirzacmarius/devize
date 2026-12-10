import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internalMutation, mutation, query } from "../_generated/server";
import { createJob, failJob, finishJob, startJob, withUsage } from "../ai/jobs";
import { aiModel } from "../ai/models";
import { aiUsage } from "../ai/validators";
import { requireSuperAdmin } from "../lib/roles";
import { deleteManufacturer } from "../manufacturers/admin";
import { nameKey } from "../manufacturers/lib/text";
import { discoveryCategories, discoveryCategory } from "./lib/categories";
import { siteDomain } from "./lib/discovery";
import { logEvent } from "./journal";
import { discoveredFirm } from "./validators";

// The names a discovery is told Devize already has, so it looks further.
const KNOWN_NAMES = 400;

/** The discovery queued or running, if any: one runs at a time. */
export async function activeDiscovery(ctx: QueryCtx) {
  for (const status of ["queued", "running"] as const) {
    const jobs = await ctx.db
      .query("aiJobs")
      .withIndex("by_status", (q) => q.eq("status", status))
      .take(200);
    const job = jobs.find(
      (candidate) => candidate.kind === "producer_discovery",
    );
    if (job) {
      return job;
    }
  }
  return null;
}

/**
 * Starts a discovery of one category's Producători, for `createdBy`. `userId`
 * is the super admin who asked; none when the agent started it by itself.
 */
export async function startDiscovery(
  ctx: MutationCtx,
  fields: { category: string; createdBy: Id<"users">; userId?: Id<"users"> },
): Promise<Id<"aiJobs">> {
  const category = discoveryCategory(fields.category);
  if (!category) {
    throw new ConvexError({ code: "invalid", field: "category" });
  }
  if (await activeDiscovery(ctx)) {
    throw new ConvexError({ code: "already_running" });
  }
  const aiJobId = await createJob(ctx, {
    kind: "producer_discovery",
    model: aiModel(),
    createdBy: fields.createdBy,
  });
  await ctx.db.insert("agentDiscoveryRuns", {
    aiJobId,
    category: category.key,
    userId: fields.userId,
  });
  await ctx.scheduler.runAfter(0, internal.producerAgent.discoveryAi.discover, {
    jobId: aiJobId,
  });
  await logEvent(ctx, {
    kind: "discovery_started",
    userId: fields.userId,
    aiJobId,
    detail: category.name,
  });
  return aiJobId;
}

/** Looks for new Producători of one category. Nothing is sent. */
export const start = mutation({
  args: { category: v.string() },
  returns: v.id("aiJobs"),
  handler: async (ctx, args) => {
    const admin = await requireSuperAdmin(ctx);
    return await startDiscovery(ctx, {
      category: args.category,
      createdBy: admin._id,
      userId: admin._id,
    });
  },
});

/** Marks a discovery running and returns what the model needs to know. */
export const begin = internalMutation({
  args: { jobId: v.id("aiJobs") },
  returns: v.union(
    v.null(),
    v.object({
      model: v.string(),
      category: v.string(),
      known: v.array(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const job = await startJob(ctx, args.jobId);
    if (!job) {
      return null;
    }
    const run = await ctx.db
      .query("agentDiscoveryRuns")
      .withIndex("by_aiJobId", (q) => q.eq("aiJobId", job._id))
      .unique();
    if (!run || !discoveryCategory(run.category)) {
      await failJob(ctx, job, "not_found");
      return null;
    }
    const known: string[] = [];
    for await (const manufacturer of ctx.db.query("manufacturers")) {
      known.push(manufacturer.displayName ?? manufacturer.name);
      if (known.length >= KNOWN_NAMES) {
        break;
      }
    }
    return { model: job.model ?? aiModel(), category: run.category, known };
  },
});

/** Whether Devize has the firm already, or was told to leave it alone. */
async function isKnown(
  ctx: QueryCtx,
  firm: { name: string; website?: string },
  domains: ReadonlySet<string>,
): Promise<boolean> {
  const key = nameKey(firm.name);
  const [manufacturer, rejected] = await Promise.all([
    ctx.db
      .query("manufacturers")
      .withIndex("by_nameKey", (q) => q.eq("nameKey", key))
      .first(),
    ctx.db
      .query("agentRejections")
      .withIndex("by_nameKey", (q) => q.eq("nameKey", key))
      .first(),
  ]);
  if (manufacturer || rejected) {
    return true;
  }
  const domain = siteDomain(firm.website);
  if (!domain) {
    return false;
  }
  if (domains.has(domain)) {
    return true;
  }
  const [rejectedDomain, suppressed] = await Promise.all([
    ctx.db
      .query("agentRejections")
      .withIndex("by_domain", (q) => q.eq("domain", domain))
      .first(),
    ctx.db
      .query("suppressionList")
      .withIndex("by_value", (q) => q.eq("value", `@${domain}`))
      .first(),
  ]);
  return rejectedDomain !== null || suppressed !== null;
}

/**
 * Adds the firms a discovery found as Producători to research, each with
 * what the discovery knew and a line in the journal. Firms added meanwhile,
 * turned down or asking us to stop are left out.
 */
export const save = internalMutation({
  args: {
    jobId: v.id("aiJobs"),
    usage: aiUsage,
    firms: v.array(discoveredFirm),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("aiJobs", args.jobId);
    if (!job) {
      return null;
    }
    if (job.status !== "running") {
      // Cancelled meanwhile: what it found is dropped, what it cost counts.
      await ctx.db.patch("aiJobs", job._id, withUsage(job, args.usage));
      return null;
    }
    const run = await ctx.db
      .query("agentDiscoveryRuns")
      .withIndex("by_aiJobId", (q) => q.eq("aiJobId", job._id))
      .unique();
    if (!run || !job.createdBy) {
      await failJob(ctx, job, "not_found", args.usage);
      return null;
    }
    const domains = new Set<string>();
    for await (const manufacturer of ctx.db.query("manufacturers")) {
      const domain = siteDomain(manufacturer.website);
      if (domain) {
        domains.add(domain);
      }
    }
    let created = 0;
    for (const firm of args.firms) {
      if (await isKnown(ctx, firm, domains)) {
        continue;
      }
      const manufacturerId = await ctx.db.insert("manufacturers", {
        name: firm.name,
        nameKey: nameKey(firm.name),
        // Wave 0: found by the agent, not on the outreach plan's list.
        wave: 0,
        hints: firm.reason || undefined,
        status: "new",
        normsStatus: "unknown",
        claimStatus: "unclaimed",
        website: firm.website,
        legalName: firm.legalName,
        brands: firm.brands,
        categories: firm.categories,
        mainProducts: firm.mainProducts,
        retailers: firm.retailers,
        existingNorms: [],
        technicalDocs: [],
        declaredConsumption: [],
        createdBy: job.createdBy,
      });
      await ctx.db.insert("agentDiscoveries", {
        manufacturerId,
        runId: run._id,
        category: run.category,
        kind: firm.kind,
        sizeBand: firm.sizeBand,
        sizeSourceUrl: firm.sizeSourceUrl,
        hasDatasheets: firm.hasDatasheets,
        reason: firm.reason,
        sources: firm.sources,
      });
      await logEvent(ctx, {
        kind: "manufacturer_found",
        manufacturer: { _id: manufacturerId, name: firm.name },
        userId: run.userId,
        aiJobId: job._id,
        detail: firm.reason,
      });
      await ctx.scheduler.runAfter(
        0,
        internal.producerAgent.priority.recomputeOne,
        { manufacturerId },
      );
      const domain = siteDomain(firm.website);
      if (domain) {
        domains.add(domain);
      }
      created++;
    }
    await ctx.db.patch("agentDiscoveryRuns", run._id, {
      found: args.firms.length,
      created,
    });
    await finishJob(ctx, job._id, {
      status: "succeeded",
      usage: args.usage,
      result: { found: args.firms.length, created },
    });
    return null;
  },
});

/** Records a failed discovery, and its cost even when it was cancelled. */
export const fail = internalMutation({
  args: { jobId: v.id("aiJobs"), error: v.string(), usage: aiUsage },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("aiJobs", args.jobId);
    if (!job) {
      return null;
    }
    if (job.status === "queued" || job.status === "running") {
      await failJob(ctx, job, args.error, args.usage);
    } else {
      await ctx.db.patch("aiJobs", job._id, withUsage(job, args.usage));
    }
    return null;
  },
});

/** The latest discoveries, with their category, outcome and cost. */
export const runs = query({
  args: {},
  returns: v.array(
    v.object({
      aiJobId: v.id("aiJobs"),
      category: v.string(),
      status: v.string(),
      error: v.optional(v.string()),
      found: v.optional(v.number()),
      created: v.optional(v.number()),
      costUsd: v.optional(v.number()),
      startedAt: v.number(),
      byAgent: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    await requireSuperAdmin(ctx);
    const runs = await ctx.db
      .query("agentDiscoveryRuns")
      .order("desc")
      .take(20);
    const rows = [];
    for (const run of runs) {
      const job = await ctx.db.get("aiJobs", run.aiJobId);
      rows.push({
        aiJobId: run.aiJobId,
        category: run.category,
        status: job?.status ?? "failed",
        error: job?.error,
        found: run.found,
        created: run.created,
        costUsd: job?.costUsd,
        startedAt: run._creationTime,
        byAgent: run.userId === undefined,
      });
    }
    return rows;
  },
});

/** The categories a discovery can search, in the order the agent goes. */
export const categories = query({
  args: {},
  returns: v.array(
    v.object({
      key: v.string(),
      name: v.string(),
      lastRunAt: v.optional(v.number()),
    }),
  ),
  handler: async (ctx) => {
    await requireSuperAdmin(ctx);
    const result = [];
    for (const category of discoveryCategories) {
      const last = await ctx.db
        .query("agentDiscoveryRuns")
        .withIndex("by_category", (q) => q.eq("category", category.key))
        .order("desc")
        .first();
      result.push({
        key: category.key,
        name: category.name,
        lastRunAt: last?._creationTime,
      });
    }
    return result;
  },
});

/**
 * Turns down a firm the discovery added: it is deleted, and no discovery
 * adds it again. Refused once the firm was written to or is in use; exclude
 * it instead.
 */
export async function rejectFound(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  adminId: Id<"users">,
) {
  const discovery = await ctx.db
    .query("agentDiscoveries")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .first();
  if (!discovery) {
    throw new ConvexError({ code: "invalid" });
  }
  const messages = await ctx.db
    .query("outreachMessages")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .take(50);
  if (
    messages.some(
      (message) => message.status === "sent" || message.status === "approved",
    ) ||
    manufacturer.answeredAt !== undefined
  ) {
    throw new ConvexError({ code: "in_touch" });
  }
  await deleteManufacturer(ctx, manufacturer);
  await ctx.db.insert("agentRejections", {
    nameKey: manufacturer.nameKey,
    domain: siteDomain(manufacturer.website),
    rejectedBy: adminId,
  });
  const found = await ctx.db
    .query("agentEvents")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .take(50);
  const now = Date.now();
  for (const event of found) {
    if (event.kind === "manufacturer_found" && event.undoneAt === undefined) {
      await ctx.db.patch("agentEvents", event._id, {
        undoneAt: now,
        undoneBy: adminId,
      });
    }
  }
  await logEvent(ctx, {
    kind: "candidate_rejected",
    manufacturer,
    userId: adminId,
  });
}

export const reject = mutation({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireSuperAdmin(ctx);
    const manufacturer = await ctx.db.get("manufacturers", args.manufacturerId);
    if (!manufacturer) {
      throw new ConvexError({ code: "not_found" });
    }
    await rejectFound(ctx, manufacturer, admin._id);
    return null;
  },
});
