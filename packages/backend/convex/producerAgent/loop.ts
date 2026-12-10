import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { env, internalMutation } from "../_generated/server";
import { activeResearchJob, queueResearch } from "../manufacturers/admin";
import { activeDiscovery, startDiscovery } from "./discovery";
import { startDossier } from "./dossiers";
import { draftDueFollowups } from "./followups";
import { logEvent } from "./journal";
import { nextCategory } from "./lib/categories";
import { pickDatasheet } from "./lib/datasheets";
import { romanianDayStart, romanianMonthStart } from "./lib/time";
import { getSettingsRow, jobsSince, monthSpendUsd } from "./settings";

const DAY_MS = 24 * 60 * 60 * 1000;
// At most this many research jobs and dossiers start in one hourly run, so
// a day's allowance spreads over the day; research jobs start this far apart.
const PER_RUN = 2;
const RESEARCH_SPACING_MS = 45_000;
// How deep in the priority list a run looks for work.
const LOOK_AHEAD = 200;

/** The best-ranked Producători that fit `wanted`, at most `count`. */
async function byPriority(
  ctx: QueryCtx,
  count: number,
  wanted: (manufacturer: Doc<"manufacturers">) => Promise<boolean>,
): Promise<Doc<"manufacturers">[]> {
  const picked: Doc<"manufacturers">[] = [];
  if (count <= 0) {
    return picked;
  }
  const scores = await ctx.db
    .query("agentScores")
    .withIndex("by_score")
    .order("desc")
    .take(LOOK_AHEAD);
  for (const score of scores) {
    if (score.blocked) {
      continue;
    }
    const manufacturer = await ctx.db.get(
      "manufacturers",
      score.manufacturerId,
    );
    if (manufacturer && (await wanted(manufacturer))) {
      picked.push(manufacturer);
      if (picked.length >= count) {
        break;
      }
    }
  }
  return picked;
}

/**
 * The agent's hourly run, while it is on: the follow-ups that are due, then,
 * within its budget, one discovery when the week's are not used up, and
 * research and dossiers for the best-ranked Producători, within each day's
 * allowance. Research ends in a first email draft and follow-ups are drafts
 * too: each waits for a person's approval, as always.
 */
export const tick = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const settings = await getSettingsRow(ctx);
    if (!settings?.enabled) {
      return null;
    }
    const now = Date.now();
    // Follow-ups cost no AI, so they go on when the budget is spent.
    await draftDueFollowups(ctx, now);
    if (!env.ANTHROPIC_API_KEY?.trim()) {
      return null;
    }
    const spent = await monthSpendUsd(ctx, now);
    if (spent >= settings.monthlyBudgetUsd) {
      const noted = await ctx.db
        .query("agentEvents")
        .withIndex("by_kind", (q) =>
          q
            .eq("kind", "budget_reached")
            .gte("_creationTime", romanianMonthStart(now)),
        )
        .first();
      if (!noted) {
        await logEvent(ctx, {
          kind: "budget_reached",
          detail: `${spent.toFixed(2)} / ${settings.monthlyBudgetUsd} USD`,
        });
      }
      return null;
    }
    const createdBy = settings.updatedBy;

    const discoveries = await jobsSince(
      ctx,
      "producer_discovery",
      now - 7 * DAY_MS,
    );
    if (
      discoveries < settings.discoveriesPerWeek &&
      !(await activeDiscovery(ctx))
    ) {
      const lastRuns = new Map<string, number>();
      for await (const run of ctx.db.query("agentDiscoveryRuns")) {
        lastRuns.set(
          run.category,
          Math.max(lastRuns.get(run.category) ?? 0, run._creationTime),
        );
      }
      await startDiscovery(ctx, {
        category: nextCategory(lastRuns).key,
        createdBy,
      });
    }

    const today = romanianDayStart(now);
    const researchLeft =
      settings.researchPerDay -
      (await jobsSince(ctx, "manufacturer_research", today));
    const toResearch = await byPriority(
      ctx,
      Math.min(researchLeft, PER_RUN),
      async (manufacturer) =>
        manufacturer.status === "new" &&
        manufacturer.researchedAt === undefined &&
        !(await activeResearchJob(ctx, manufacturer._id)),
    );
    for (const [index, manufacturer] of toResearch.entries()) {
      const aiJobId = await queueResearch(
        ctx,
        createdBy,
        manufacturer._id,
        index * RESEARCH_SPACING_MS,
      );
      await logEvent(ctx, { kind: "research_started", manufacturer, aiJobId });
    }

    const dossiersLeft =
      settings.dossiersPerDay -
      (await jobsSince(ctx, "producer_sample_norm", today));
    const toPrepare = await byPriority(
      ctx,
      Math.min(dossiersLeft, PER_RUN),
      async (manufacturer) => {
        if (
          manufacturer.researchedAt === undefined ||
          manufacturer.claimStatus === "claimed" ||
          !pickDatasheet(manufacturer.technicalDocs)
        ) {
          return false;
        }
        const dossier = await ctx.db
          .query("agentDossiers")
          .withIndex("by_manufacturerId", (q) =>
            q.eq("manufacturerId", manufacturer._id),
          )
          .first();
        return dossier === null;
      },
    );
    for (const manufacturer of toPrepare) {
      await startDossier(ctx, manufacturer, { createdBy });
    }
    return null;
  },
});
