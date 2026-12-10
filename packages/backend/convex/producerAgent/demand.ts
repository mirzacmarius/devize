import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internalMutation, mutation } from "../_generated/server";
import { requireMember } from "../lib/access";
import { monthsUntil, romanianMonth } from "../lib/dates";
import { holdsWords, searchKeys } from "./lib/brands";

// How many months of searches count towards a Producător's demand, and how
// long Devize keeps them at all.
export const DEMAND_MONTHS = 3;
const KEPT_MONTHS = 12;

/**
 * Counts a catalog search that found no norm of the Producător it names. The
 * catalog calls it when a search shows no producer norm; only a Producător
 * whose name or brand the search holds, and that has no published norm,
 * counts. The words searched are not kept.
 */
export const noteSearch = mutation({
  args: { organizationId: v.id("organizations"), text: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireMember(ctx, args.organizationId);
    const text = args.text.slice(0, 200);
    const keys = searchKeys(text);
    if (keys.length === 0) {
      return null;
    }
    const named = new Set<Id<"manufacturers">>();
    for (const key of keys) {
      const rows = await ctx.db
        .query("agentBrands")
        .withIndex("by_key", (q) => q.eq("key", key))
        .take(5);
      for (const row of rows) {
        named.add(row.manufacturerId);
      }
    }
    const month = romanianMonth(Date.now());
    for (const manufacturerId of [...named].slice(0, 5)) {
      const published = await ctx.db
        .query("norms")
        .withIndex("by_manufacturerId_and_status_and_code", (q) =>
          q.eq("manufacturerId", manufacturerId).eq("status", "published"),
        )
        .first();
      if (!published) {
        await count(ctx, manufacturerId, month, args.organizationId);
      }
    }
    return null;
  },
});

async function count(
  ctx: MutationCtx,
  manufacturerId: Id<"manufacturers">,
  month: string,
  organizationId: Id<"organizations">,
) {
  const firm = await ctx.db
    .query("searchDemandFirms")
    .withIndex("by_manufacturerId_and_month_and_organizationId", (q) =>
      q
        .eq("manufacturerId", manufacturerId)
        .eq("month", month)
        .eq("organizationId", organizationId),
    )
    .unique();
  if (!firm) {
    await ctx.db.insert("searchDemandFirms", {
      manufacturerId,
      month,
      organizationId,
    });
  }
  const row = await ctx.db
    .query("searchDemand")
    .withIndex("by_manufacturerId_and_month", (q) =>
      q.eq("manufacturerId", manufacturerId).eq("month", month),
    )
    .unique();
  if (row) {
    await ctx.db.patch("searchDemand", row._id, {
      searches: row.searches + 1,
      firms: row.firms + (firm ? 0 : 1),
    });
  } else {
    await ctx.db.insert("searchDemand", {
      manufacturerId,
      month,
      searches: 1,
      firms: 1,
    });
  }
}

/**
 * The searches for a Producător in the last few months, and how many
 * different firms made them.
 */
export async function searchDemandOf(
  ctx: QueryCtx,
  manufacturerId: Id<"manufacturers">,
  now: number,
): Promise<{ searchFirms: number; searches: number }> {
  const firms = new Set<Id<"organizations">>();
  let searches = 0;
  for (const month of monthsUntil(romanianMonth(now), DEMAND_MONTHS)) {
    const row = await ctx.db
      .query("searchDemand")
      .withIndex("by_manufacturerId_and_month", (q) =>
        q.eq("manufacturerId", manufacturerId).eq("month", month),
      )
      .unique();
    if (!row) {
      continue;
    }
    searches += row.searches;
    const rows = await ctx.db
      .query("searchDemandFirms")
      .withIndex("by_manufacturerId_and_month_and_organizationId", (q) =>
        q.eq("manufacturerId", manufacturerId).eq("month", month),
      )
      .take(500);
    for (const firm of rows) {
      firms.add(firm.organizationId);
    }
  }
  return { searchFirms: firms.size, searches };
}

/**
 * How many firms named one of the Producător's brands in a resource of
 * their own: they use its products, but have no norm of its to pick.
 */
export async function resourceFirms(
  ctx: QueryCtx,
  keys: readonly string[],
): Promise<number> {
  const firms = new Set<Id<"organizations">>();
  for (const key of keys) {
    const rows = await ctx.db
      .query("resources")
      .withSearchIndex("search_nameKey", (q) =>
        q.search("nameKey", key).eq("visibility", "private"),
      )
      .take(100);
    for (const row of rows) {
      if (row.organizationId && holdsWords(row.nameKey, key)) {
        firms.add(row.organizationId);
      }
    }
  }
  return firms.size;
}

/** Deletes the searches a firm being deleted made, a batch at a time. */
export async function deleteFirmSearchDemand(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  limit: number,
): Promise<number> {
  const rows = await ctx.db
    .query("searchDemandFirms")
    .withIndex("by_organizationId", (q) =>
      q.eq("organizationId", organizationId),
    )
    .take(limit);
  for (const row of rows) {
    await ctx.db.delete("searchDemandFirms", row._id);
  }
  return rows.length;
}

/** Deletes searches older than a year, a batch at a time. */
export const prune = internalMutation({
  args: { now: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const [oldest] = monthsUntil(romanianMonth(args.now), KEPT_MONTHS);
    if (!oldest) {
      return null;
    }
    const firms = await ctx.db
      .query("searchDemandFirms")
      .withIndex("by_month", (q) => q.lt("month", oldest))
      .take(500);
    for (const row of firms) {
      await ctx.db.delete("searchDemandFirms", row._id);
    }
    // The counts carry no firm; they go with the same year.
    const counts = await ctx.db
      .query("searchDemand")
      .withIndex("by_month", (q) => q.lt("month", oldest))
      .take(500 - firms.length);
    for (const row of counts) {
      await ctx.db.delete("searchDemand", row._id);
    }
    const deleted = firms.length + counts.length;
    if (deleted >= 500) {
      await ctx.scheduler.runAfter(0, internal.producerAgent.demand.prune, {
        now: args.now,
      });
    }
    return null;
  },
});
