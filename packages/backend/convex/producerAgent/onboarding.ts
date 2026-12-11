import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { mutation, query } from "../_generated/server";
import { freeCode, insertDraftNorm } from "../catalog/norms";
import { isProducer, requireUserId } from "../lib/access";
import { forbidden, notFound } from "../lib/errors";
import { logEvent } from "./journal";

/**
 * The sample norm in a Producător's dossier that its own people may still
 * start a draft from: ready, and not used yet, or used for a draft they
 * since deleted.
 */
async function offeredSample(
  ctx: QueryCtx,
  manufacturerId: Id<"manufacturers">,
): Promise<{
  dossier: Doc<"agentDossiers">;
  norm: NonNullable<Doc<"agentDossiers">["norm"]>;
  draftId: Id<"norms"> | null;
} | null> {
  const dossier = await ctx.db
    .query("agentDossiers")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturerId),
    )
    .first();
  if (dossier?.status !== "ready" || !dossier.norm) {
    return null;
  }
  const draft = dossier.normId
    ? await ctx.db.get("norms", dossier.normId)
    : null;
  return { dossier, norm: dossier.norm, draftId: draft?._id ?? null };
}

/**
 * What the agent prepared for a Producător that claimed its profile (ADR
 * 0058): the sample norm Devize AI wrote from one of its public data sheets,
 * and the draft started from it, if any. Only the producer's own people see
 * it; the sample was never published.
 */
export const sample = query({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.union(
    v.null(),
    v.object({
      code: v.string(),
      title: v.string(),
      unit: v.string(),
      product: v.string(),
      resources: v.number(),
      datasheet: v.union(
        v.null(),
        v.object({ title: v.string(), url: v.string() }),
      ),
      checks: v.array(v.string()),
      draftId: v.union(v.null(), v.id("norms")),
    }),
  ),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId || !(await isProducer(ctx, args.manufacturerId, userId))) {
      return null;
    }
    const offered = await offeredSample(ctx, args.manufacturerId);
    if (!offered) {
      return null;
    }
    const { dossier, norm } = offered;
    return {
      code: norm.norm.code,
      title: norm.norm.title,
      unit: norm.norm.unit,
      product: norm.product.name,
      resources: norm.resources.length,
      datasheet: dossier.datasheet ?? null,
      checks: norm.checks,
      draftId: offered.draftId,
    };
  },
});

/**
 * Starts a draft norm of the producer's own from the sample in its dossier,
 * for its people to check against the data sheet and send for review. A
 * second call opens the same draft while it exists.
 */
export const startFromSample = mutation({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.id("norms"),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    // Devize staff may edit a producer's catalog, but the sample is the
    // producer's to take or leave.
    if (!(await isProducer(ctx, args.manufacturerId, userId))) {
      throw forbidden("manufacturer");
    }
    const manufacturer = await ctx.db.get("manufacturers", args.manufacturerId);
    const offered = await offeredSample(ctx, args.manufacturerId);
    if (!manufacturer || !offered) {
      throw notFound("agentDossiers");
    }
    if (offered.draftId) {
      return offered.draftId;
    }
    const { dossier, norm } = offered;
    const scope = {
      source: "manufacturer" as const,
      manufacturerId: manufacturer._id,
    };
    const normId = await insertDraftNorm(ctx, {
      ...scope,
      ...norm.norm,
      code: await freeCode(ctx, scope, norm.norm.code),
      resources: norm.resources,
      createdBy: userId,
      sourcePages: norm.sourcePages,
    });
    await ctx.db.patch("agentDossiers", dossier._id, { normId });
    await logEvent(ctx, {
      kind: "sample_used",
      manufacturer,
      userId,
      detail: norm.norm.code,
    });
    return normId;
  },
});
