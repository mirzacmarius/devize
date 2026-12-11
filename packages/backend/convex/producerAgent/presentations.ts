import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { env, mutation, query } from "../_generated/server";
import { notFound } from "../lib/errors";
import { getSuperAdmin, requireSuperAdmin } from "../lib/roles";
import { newToken } from "../lib/tokens";
import { DEMAND_SHOWN_FROM } from "../manufacturers/lib/emailTemplate";
import { logEvent } from "./journal";

// A presentation link lasts 60 days: long enough for a firm to come back to
// it, short enough that an old email doesn't keep it open.
export const PRESENTATION_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
// Asking again gives the link already out while it has this long left, so a
// redrafted answer doesn't mint a new one.
const REUSE_MS = 14 * DAY_MS;
// Opening the page again within this long is the same visit.
const VISIT_GAP_MS = 30 * 60 * 1000;
// An expired link still says it expired for this long, then goes.
const KEEP_EXPIRED_MS = 90 * DAY_MS;

/** The page that opens a presentation, or null when SITE_URL isn't set. */
export function presentationUrl(token: string): string | null {
  const site = env.SITE_URL?.trim().replace(/\/+$/, "");
  return site ? `${site}/prezentare/${token}` : null;
}

/** Whether Devize may still present itself to the firm. */
function presentable(manufacturer: Doc<"manufacturers"> | null) {
  return (
    manufacturer !== null &&
    manufacturer.status !== "excluded" &&
    manufacturer.status !== "declined"
  );
}

async function presentationsOf(
  ctx: QueryCtx,
  manufacturerId: Id<"manufacturers">,
) {
  return await ctx.db
    .query("producerPresentations")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturerId),
    )
    .order("desc")
    .take(20);
}

/**
 * The link to the page presenting Devize to a Producător: the one already
 * out while it has two weeks left, else a new one. Links that expired long
 * ago go.
 */
export async function presentationFor(
  ctx: MutationCtx,
  manufacturerId: Id<"manufacturers">,
  createdBy: Id<"users">,
): Promise<{ token: string; url: string | null; expiresAt: number }> {
  const now = Date.now();
  const existing = await presentationsOf(ctx, manufacturerId);
  for (const row of existing) {
    if (row.expiresAt + KEEP_EXPIRED_MS < now) {
      await ctx.db.delete("producerPresentations", row._id);
    }
  }
  const current = existing.find((row) => row.expiresAt - now >= REUSE_MS);
  if (current) {
    return {
      token: current.token,
      url: presentationUrl(current.token),
      expiresAt: current.expiresAt,
    };
  }
  const token = newToken();
  const expiresAt = now + PRESENTATION_DAYS * DAY_MS;
  await ctx.db.insert("producerPresentations", {
    manufacturerId,
    token,
    expiresAt,
    createdBy,
    views: 0,
  });
  return { token, url: presentationUrl(token), expiresAt };
}

async function presentationByToken(ctx: QueryCtx, token: string) {
  if (!/^[0-9a-f]{48}$/.test(token)) {
    return null;
  }
  return await ctx.db
    .query("producerPresentations")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
}

/**
 * The page presenting Devize to a Producător, for whoever has the link: the
 * firm's name, how many firms use or look for its products in Devize (only
 * from 3, like the emails), the product the agent wrote a sample norm for,
 * and whether the profile is claimed yet. Null for a link nobody was given,
 * or a firm that declined; "expired" once its 60 days are over.
 */
export const view = query({
  args: { token: v.string() },
  returns: v.union(
    v.null(),
    v.object({ status: v.literal("expired"), firm: v.string() }),
    v.object({
      status: v.literal("open"),
      firm: v.string(),
      manufacturerId: v.id("manufacturers"),
      claimed: v.boolean(),
      firms: v.optional(v.number()),
      searchers: v.optional(v.number()),
      sample: v.optional(
        v.object({ product: v.string(), resources: v.number() }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const presentation = await presentationByToken(ctx, args.token);
    if (!presentation) {
      return null;
    }
    const manufacturer = await ctx.db.get(
      "manufacturers",
      presentation.manufacturerId,
    );
    if (!manufacturer || !presentable(manufacturer)) {
      return null;
    }
    const firm = manufacturer.displayName ?? manufacturer.name;
    if (presentation.expiresAt <= Date.now()) {
      return { status: "expired" as const, firm };
    }
    const [score, dossier] = await Promise.all([
      ctx.db
        .query("agentScores")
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
    const shown = (count: number | undefined) =>
      count !== undefined && count >= DEMAND_SHOWN_FROM ? count : undefined;
    const firms = shown(score?.demand.resourceFirms);
    const searchers = shown(score?.demand.searchFirms);
    const product =
      dossier?.status === "ready" ? dossier.norm?.product.name.trim() : "";
    return {
      status: "open" as const,
      firm,
      manufacturerId: manufacturer._id,
      claimed: manufacturer.claimStatus === "claimed",
      ...(firms ? { firms } : {}),
      ...(searchers ? { searchers } : {}),
      ...(product && dossier?.norm
        ? {
            sample: {
              product,
              resources: dossier.norm.resources.length,
            },
          }
        : {}),
    };
  },
});

/**
 * Counts a visit to the page, once per half hour; the first one goes in the
 * agent's journal. A super admin looking at it doesn't count.
 */
export const noteView = mutation({
  args: { token: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const presentation = await presentationByToken(ctx, args.token);
    const now = Date.now();
    if (!presentation || presentation.expiresAt <= now) {
      return null;
    }
    if (await getSuperAdmin(ctx)) {
      return null;
    }
    if (
      presentation.lastViewedAt !== undefined &&
      now - presentation.lastViewedAt < VISIT_GAP_MS
    ) {
      return null;
    }
    const manufacturer = await ctx.db.get(
      "manufacturers",
      presentation.manufacturerId,
    );
    if (!manufacturer || !presentable(manufacturer)) {
      return null;
    }
    await ctx.db.patch("producerPresentations", presentation._id, {
      views: presentation.views + 1,
      firstViewedAt: presentation.firstViewedAt ?? now,
      lastViewedAt: now,
    });
    if (presentation.firstViewedAt === undefined) {
      await logEvent(ctx, { kind: "presentation_viewed", manufacturer });
    }
    return null;
  },
});

const presentationRow = v.object({
  url: v.union(v.null(), v.string()),
  expiresAt: v.number(),
  views: v.number(),
  lastViewedAt: v.optional(v.number()),
});

/** The firm's latest presentation link and how often it was opened. */
export const forManufacturer = query({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.union(v.null(), presentationRow),
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const [latest] = await presentationsOf(ctx, args.manufacturerId);
    if (!latest) {
      return null;
    }
    return {
      url: presentationUrl(latest.token),
      expiresAt: latest.expiresAt,
      views: latest.views,
      ...(latest.lastViewedAt !== undefined
        ? { lastViewedAt: latest.lastViewedAt }
        : {}),
    };
  },
});

/**
 * Makes the presentation link for a super admin to send by hand, say after
 * a call: the one already out while it has two weeks left.
 */
export const create = mutation({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.object({ url: v.union(v.null(), v.string()) }),
  handler: async (ctx, args) => {
    const admin = await requireSuperAdmin(ctx);
    const manufacturer = await ctx.db.get("manufacturers", args.manufacturerId);
    if (!manufacturer || !presentable(manufacturer)) {
      throw notFound("manufacturer");
    }
    const link = await presentationFor(ctx, manufacturer._id, admin._id);
    return { url: link.url };
  },
});
