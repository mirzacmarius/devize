import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internalMutation, query } from "../_generated/server";
import { requireSuperAdmin } from "../lib/roles";
import { isSuppressed } from "../manufacturers/admin";
import { resourceFirms, searchDemandOf } from "./demand";
import { brandKeys } from "./lib/brands";
import { siteDomain } from "./lib/discovery";
import { priorityOf } from "./lib/score";
import { demand as demandValidator, scorePart } from "./validators";

/** Whether the firm's whole domain, or every address it has, asked to stop. */
async function stopped(
  ctx: QueryCtx,
  manufacturer: Doc<"manufacturers">,
  contacts: Doc<"manufacturerContacts">[],
): Promise<boolean> {
  const domain = siteDomain(manufacturer.website);
  if (domain) {
    const row = await ctx.db
      .query("suppressionList")
      .withIndex("by_value", (q) => q.eq("value", `@${domain}`))
      .first();
    if (row) {
      return true;
    }
  }
  const emails = contacts.flatMap((contact) => contact.email ?? []);
  if (emails.length === 0) {
    return false;
  }
  for (const email of emails) {
    if (!(await isSuppressed(ctx, email))) {
      return false;
    }
  }
  return true;
}

/** The words the catalog's searches are matched to the Producător by. */
async function rebuildBrands(
  ctx: MutationCtx,
  manufacturerId: Id<"manufacturers">,
  keys: readonly string[],
) {
  const existing = await ctx.db
    .query("agentBrands")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturerId),
    )
    .take(50);
  const wanted = new Set(keys);
  for (const row of existing) {
    if (wanted.has(row.key)) {
      wanted.delete(row.key);
    } else {
      await ctx.db.delete("agentBrands", row._id);
    }
  }
  for (const key of wanted) {
    await ctx.db.insert("agentBrands", { key, manufacturerId });
  }
}

/** How much contractors in Devize already reach for the Producător. */
export async function demandFor(
  ctx: QueryCtx,
  manufacturer: Doc<"manufacturers">,
  now: number,
) {
  const keys = brandKeys(manufacturer);
  const search = await searchDemandOf(ctx, manufacturer._id, now);
  return {
    resourceFirms: await resourceFirms(ctx, keys),
    searchFirms: search.searchFirms,
    searches: search.searches,
  };
}

/** Works out a Producător's priority again and keeps it. */
export async function recompute(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  now: number,
) {
  await rebuildBrands(ctx, manufacturer._id, brandKeys(manufacturer));
  const demand = await demandFor(ctx, manufacturer, now);
  const contacts = await ctx.db
    .query("manufacturerContacts")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .take(50);
  let companyContacts = 0;
  for (const contact of contacts) {
    if (
      contact.email &&
      (contact.kind === "generic" || contact.kind === "department") &&
      (contact.sourceVerified || contact.origin === "manual") &&
      !(await isSuppressed(ctx, contact.email))
    ) {
      companyContacts++;
    }
  }
  const published = await ctx.db
    .query("norms")
    .withIndex("by_manufacturerId_and_status_and_code", (q) =>
      q.eq("manufacturerId", manufacturer._id).eq("status", "published"),
    )
    .first();
  const discovery = await ctx.db
    .query("agentDiscoveries")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .first();
  const score = priorityOf({
    status: manufacturer.status,
    normsStatus: manufacturer.normsStatus,
    claimStatus: manufacturer.claimStatus,
    researched: manufacturer.researchedAt !== undefined,
    existingNorms: manufacturer.existingNorms.length,
    technicalDocs: manufacturer.technicalDocs.length,
    declaredConsumption: manufacturer.declaredConsumption.length,
    retailers: manufacturer.retailers.length,
    kind: discovery?.kind,
    sizeBand: discovery?.sizeBand,
    hasDatasheets: discovery?.hasDatasheets,
    companyContacts,
    forms: contacts.filter((contact) => contact.kind === "form").length,
    suppressed: await stopped(ctx, manufacturer, contacts),
    publishedNorms: published !== null,
    demand,
  });
  const row = {
    manufacturerId: manufacturer._id,
    score: score.score,
    parts: score.parts,
    blocked: score.blocked,
    demand,
    computedAt: now,
  };
  const existing = await ctx.db
    .query("agentScores")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .first();
  if (existing) {
    await ctx.db.replace("agentScores", existing._id, row);
  } else {
    await ctx.db.insert("agentScores", row);
  }
  return score;
}

/** Works out one Producător's priority again, after research or a change. */
export const recomputeOne = internalMutation({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const manufacturer = await ctx.db.get("manufacturers", args.manufacturerId);
    if (manufacturer) {
      await recompute(ctx, manufacturer, Date.now());
    }
    return null;
  },
});

/**
 * The daily run: every Producător's priority again, a page at a time, and
 * searches older than a year deleted.
 */
export const sweep = internalMutation({
  args: { paginationOpts: v.optional(paginationOptsValidator) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    if (!args.paginationOpts) {
      await ctx.scheduler.runAfter(0, internal.producerAgent.demand.prune, {
        now,
      });
    }
    const page = await ctx.db
      .query("manufacturers")
      .paginate(args.paginationOpts ?? { numItems: 25, cursor: null });
    for (const manufacturer of page.page) {
      await recompute(ctx, manufacturer, now);
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.producerAgent.priority.sweep, {
        paginationOpts: { numItems: 25, cursor: page.continueCursor },
      });
    }
    return null;
  },
});

/**
 * The Producători in priority order, with why, how far each got and what
 * the agent knows of it.
 */
export const ranked = query({
  args: { limit: v.optional(v.number()) },
  returns: v.array(
    v.object({
      manufacturerId: v.id("manufacturers"),
      name: v.string(),
      status: v.string(),
      claimStatus: v.string(),
      website: v.optional(v.string()),
      researched: v.boolean(),
      score: v.number(),
      parts: v.array(scorePart),
      blocked: v.optional(v.string()),
      demand: demandValidator,
      found: v.optional(
        v.object({
          category: v.string(),
          kind: v.string(),
          reason: v.string(),
        }),
      ),
      dossier: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const limit = Math.max(1, Math.min(200, Math.floor(args.limit ?? 100)));
    const scores = await ctx.db
      .query("agentScores")
      .withIndex("by_score")
      .order("desc")
      .take(limit);
    const rows = [];
    for (const score of scores) {
      const manufacturer = await ctx.db.get(
        "manufacturers",
        score.manufacturerId,
      );
      if (!manufacturer) {
        continue;
      }
      const [discovery, dossier] = await Promise.all([
        ctx.db
          .query("agentDiscoveries")
          .withIndex("by_manufacturerId", (q) =>
            q.eq("manufacturerId", manufacturer._id),
          )
          .first(),
        ctx.db
          .query("agentDossiers")
          .withIndex("by_manufacturerId", (q) =>
            q.eq("manufacturerId", manufacturer._id),
          )
          .first(),
      ]);
      rows.push({
        manufacturerId: manufacturer._id,
        name: manufacturer.displayName ?? manufacturer.name,
        status: manufacturer.status,
        claimStatus: manufacturer.claimStatus,
        website: manufacturer.website,
        researched: manufacturer.researchedAt !== undefined,
        score: score.score,
        parts: score.parts,
        blocked: score.blocked,
        demand: score.demand,
        found: discovery
          ? {
              category: discovery.category,
              kind: discovery.kind,
              reason: discovery.reason,
            }
          : undefined,
        dossier: dossier?.status,
      });
    }
    return rows;
  },
});
