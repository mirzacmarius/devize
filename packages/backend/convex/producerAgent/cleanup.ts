import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * Deletes what the agent kept about a Producător that is being deleted: its
 * discovery, score, brands, dossier, replies, presentation and search
 * counts. The journal stays: it names only the firm, and says what was done.
 */
export async function deleteAgentRows(
  ctx: MutationCtx,
  manufacturerId: Id<"manufacturers">,
) {
  for (const table of [
    "agentDiscoveries",
    "agentScores",
    "agentBrands",
    "agentDossiers",
    "producerReplies",
    "producerPresentations",
  ] as const) {
    const rows = ctx.db
      .query(table)
      .withIndex("by_manufacturerId", (q) =>
        q.eq("manufacturerId", manufacturerId),
      );
    for await (const row of rows) {
      await ctx.db.delete(table, row._id);
    }
  }
  const months = ctx.db
    .query("searchDemand")
    .withIndex("by_manufacturerId_and_month", (q) =>
      q.eq("manufacturerId", manufacturerId),
    );
  for await (const row of months) {
    await ctx.db.delete("searchDemand", row._id);
  }
  const firms = ctx.db
    .query("searchDemandFirms")
    .withIndex("by_manufacturerId_and_month_and_organizationId", (q) =>
      q.eq("manufacturerId", manufacturerId),
    );
  for await (const row of firms) {
    await ctx.db.delete("searchDemandFirms", row._id);
  }
}
