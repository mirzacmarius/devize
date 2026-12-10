import type { Infer } from "convex/values";
import { ConvexError, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { env, mutation, query } from "../_generated/server";
import type { aiJobKind } from "../ai/validators";
import { romanianMonth } from "../lib/dates";
import { requireSuperAdmin } from "../lib/roles";
import { romanianMonthStart } from "./lib/time";

type AiJobKind = Infer<typeof aiJobKind>;

// The AI work the agent does and counts against its monthly budget. Research
// started by hand counts too: it is the same work, paid from the same key.
export const agentJobKinds = [
  "manufacturer_research",
  "producer_discovery",
  "producer_sample_norm",
] as const satisfies readonly AiJobKind[];

export type AgentSettings = Pick<
  Doc<"agentSettings">,
  | "enabled"
  | "monthlyBudgetUsd"
  | "discoveriesPerWeek"
  | "researchPerDay"
  | "dossiersPerDay"
>;

// Off, and modest when turned on: research costs about 1 USD a firm.
export const defaultSettings: AgentSettings = {
  enabled: false,
  monthlyBudgetUsd: 30,
  discoveriesPerWeek: 2,
  researchPerDay: 3,
  dossiersPerDay: 3,
};

const limits = {
  monthlyBudgetUsd: 1000,
  discoveriesPerWeek: 14,
  researchPerDay: 20,
  dossiersPerDay: 20,
} as const;

export async function getSettingsRow(ctx: QueryCtx) {
  return await ctx.db.query("agentSettings").first();
}

export function effective(row: Doc<"agentSettings"> | null): AgentSettings {
  if (!row) {
    return defaultSettings;
  }
  return {
    enabled: row.enabled,
    monthlyBudgetUsd: row.monthlyBudgetUsd,
    discoveriesPerWeek: row.discoveriesPerWeek,
    researchPerDay: row.researchPerDay,
    dossiersPerDay: row.dossiersPerDay,
  };
}

/** How many AI jobs of `kind` started since `since`, up to `cap`. */
export async function jobsSince(
  ctx: QueryCtx,
  kind: AiJobKind,
  since: number,
  cap = 1000,
): Promise<number> {
  const jobs = await ctx.db
    .query("aiJobs")
    .withIndex("by_kind", (q) => q.eq("kind", kind).gte("_creationTime", since))
    .take(cap);
  return jobs.length;
}

/** What the agent's kinds of AI work cost this month, at list prices. */
export async function monthSpendUsd(
  ctx: QueryCtx,
  now: number,
): Promise<number> {
  return await spendSinceUsd(ctx, romanianMonthStart(now));
}

/** What the agent's kinds of AI work started since `since` cost. */
export async function spendSinceUsd(
  ctx: QueryCtx,
  since: number,
  until = Number.POSITIVE_INFINITY,
): Promise<number> {
  let total = 0;
  for (const kind of agentJobKinds) {
    const jobs = ctx.db
      .query("aiJobs")
      .withIndex("by_kind", (q) =>
        q
          .eq("kind", kind)
          .gte("_creationTime", since)
          .lt("_creationTime", until),
      );
    for await (const job of jobs) {
      total += job.costUsd ?? 0;
    }
  }
  return total;
}

/** The agent's settings, with what it spent this month. */
export const get = query({
  args: { now: v.number() },
  returns: v.object({
    settings: v.object({
      enabled: v.boolean(),
      monthlyBudgetUsd: v.number(),
      discoveriesPerWeek: v.number(),
      researchPerDay: v.number(),
      dossiersPerDay: v.number(),
    }),
    saved: v.boolean(),
    month: v.string(),
    spentUsd: v.number(),
    hasApiKey: v.boolean(),
  }),
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const row = await getSettingsRow(ctx);
    return {
      settings: effective(row),
      saved: row !== null,
      month: romanianMonth(args.now),
      spentUsd: await monthSpendUsd(ctx, args.now),
      hasApiKey: Boolean(env.ANTHROPIC_API_KEY?.trim()),
    };
  },
});

/**
 * Turns the agent on or off and sets how far it goes. Whoever saves is who
 * its work is done for: the firms it adds and the jobs it starts are theirs.
 */
export const update = mutation({
  args: {
    enabled: v.optional(v.boolean()),
    monthlyBudgetUsd: v.optional(v.number()),
    discoveriesPerWeek: v.optional(v.number()),
    researchPerDay: v.optional(v.number()),
    dossiersPerDay: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireSuperAdmin(ctx);
    const { enabled, ...numbers } = args;
    for (const [field, value] of Object.entries(numbers)) {
      const max = limits[field as keyof typeof limits];
      const whole = field === "monthlyBudgetUsd" || Number.isInteger(value);
      if (
        value !== undefined &&
        (!Number.isFinite(value) || !whole || value < 0 || value > max)
      ) {
        throw new ConvexError({ code: "invalid", field });
      }
    }
    const row = await getSettingsRow(ctx);
    const next = {
      ...effective(row),
      ...(enabled === undefined ? {} : { enabled }),
      ...Object.fromEntries(
        Object.entries(numbers).filter(([, value]) => value !== undefined),
      ),
      updatedBy: admin._id,
      updatedAt: Date.now(),
    };
    if (row) {
      await ctx.db.replace("agentSettings", row._id, next);
    } else {
      await ctx.db.insert("agentSettings", next);
    }
    return null;
  },
});
