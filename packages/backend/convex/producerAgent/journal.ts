import type { Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { failJob } from "../ai/jobs";
import type { agentEventKind } from "./validators";

export type AgentEventKind = Infer<typeof agentEventKind>;

/** Writes one line of the agent's journal. */
export async function logEvent(
  ctx: MutationCtx,
  fields: {
    kind: AgentEventKind;
    manufacturer?: Pick<Doc<"manufacturers">, "_id" | "name">;
    userId?: Id<"users">;
    aiJobId?: Id<"aiJobs">;
    detail?: string;
  },
): Promise<Id<"agentEvents">> {
  return await ctx.db.insert("agentEvents", {
    kind: fields.kind,
    manufacturerId: fields.manufacturer?._id,
    firm: fields.manufacturer?.name,
    userId: fields.userId,
    aiJobId: fields.aiJobId,
    detail: fields.detail?.slice(0, 300),
  });
}

/** The journal line that recorded `kind` for a job, if any. */
export async function eventForJob(
  ctx: QueryCtx,
  kind: AgentEventKind,
  aiJobId: Id<"aiJobs">,
): Promise<Doc<"agentEvents"> | null> {
  const events = await ctx.db
    .query("agentEvents")
    .withIndex("by_aiJobId", (q) => q.eq("aiJobId", aiJobId))
    .take(20);
  return events.find((event) => event.kind === kind) ?? null;
}

/**
 * Stops a job that hasn't finished: it ends as failed with `cancelled`, and
 * whatever its action still reports is only counted, never saved.
 */
export async function cancelJob(ctx: MutationCtx, aiJobId: Id<"aiJobs">) {
  const job = await ctx.db.get("aiJobs", aiJobId);
  if (job && (job.status === "queued" || job.status === "running")) {
    await failJob(ctx, job, "cancelled");
  }
}
