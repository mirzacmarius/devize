import { ConvexError, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { mutation, query } from "../_generated/server";
import { requireSuperAdmin } from "../lib/roles";
import { rejectFound } from "./discovery";
import { type AgentEventKind, cancelJob } from "./journal";
import { agentEventKind } from "./validators";

// The journal lines a super admin can undo, and how.
const undoable = new Set<AgentEventKind>([
  "discovery_started",
  "manufacturer_found",
  "research_started",
  "dossier_started",
  "followup_drafted",
]);

/** The agent's journal, newest first: all of it, or one Producător's. */
export const journal = query({
  args: { manufacturerId: v.optional(v.id("manufacturers")) },
  returns: v.array(
    v.object({
      _id: v.id("agentEvents"),
      _creationTime: v.number(),
      kind: agentEventKind,
      manufacturerId: v.optional(v.id("manufacturers")),
      firm: v.optional(v.string()),
      byAgent: v.boolean(),
      userName: v.optional(v.string()),
      detail: v.optional(v.string()),
      undoneAt: v.optional(v.number()),
      canUndo: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const { manufacturerId } = args;
    const events = manufacturerId
      ? await ctx.db
          .query("agentEvents")
          .withIndex("by_manufacturerId", (q) =>
            q.eq("manufacturerId", manufacturerId),
          )
          .order("desc")
          .take(100)
      : await ctx.db.query("agentEvents").order("desc").take(100);
    const names = new Map<string, string | undefined>();
    const rows = [];
    for (const event of events) {
      if (event.userId && !names.has(event.userId)) {
        const user = await ctx.db.get("users", event.userId);
        names.set(event.userId, user?.name ?? user?.email);
      }
      rows.push({
        _id: event._id,
        _creationTime: event._creationTime,
        kind: event.kind,
        manufacturerId: event.manufacturerId,
        firm: event.firm,
        byAgent: event.userId === undefined,
        userName: event.userId ? names.get(event.userId) : undefined,
        detail: event.detail,
        undoneAt: event.undoneAt,
        canUndo: undoable.has(event.kind) && event.undoneAt === undefined,
      });
    }
    return rows;
  },
});

/**
 * Rejects the email of `step` drafted after `since`, if nobody sent it yet:
 * the first email research drafted, or a follow-up. A rejected follow-up is
 * never drafted again.
 */
async function rejectDraftSince(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  since: number,
  step: Doc<"outreachMessages">["step"] = "initial",
) {
  const messages = await ctx.db
    .query("outreachMessages")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .order("desc")
    .take(20);
  for (const message of messages) {
    if (
      message.step === step &&
      (message.status === "draft" ||
        (step !== "initial" && message.status === "approved")) &&
      message._creationTime >= since
    ) {
      await ctx.db.patch("outreachMessages", message._id, {
        status: "rejected",
      });
    }
  }
}

/**
 * Undoes one thing the agent, or a person through it, did: a discovery or a
 * job still running stops; a firm found is turned down and deleted; research
 * that finished has its draft rejected; a dossier is deleted. AI work
 * already done stays paid for.
 */
export const undo = mutation({
  args: { eventId: v.id("agentEvents") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireSuperAdmin(ctx);
    const event = await ctx.db.get("agentEvents", args.eventId);
    if (!event) {
      throw new ConvexError({ code: "not_found" });
    }
    if (!undoable.has(event.kind) || event.undoneAt !== undefined) {
      throw new ConvexError({ code: "not_undoable" });
    }
    const manufacturer = event.manufacturerId
      ? await ctx.db.get("manufacturers", event.manufacturerId)
      : null;
    switch (event.kind) {
      case "discovery_started":
        if (event.aiJobId) {
          await cancelJob(ctx, event.aiJobId);
        }
        break;
      case "manufacturer_found":
        if (manufacturer) {
          // Marks this line undone too.
          await rejectFound(ctx, manufacturer, admin._id);
          return null;
        }
        break;
      case "research_started":
        if (event.aiJobId) {
          await cancelJob(ctx, event.aiJobId);
        }
        if (manufacturer) {
          await rejectDraftSince(ctx, manufacturer, event._creationTime);
        }
        break;
      case "followup_drafted":
        if (manufacturer) {
          // A firm gets one follow-up of each step, drafted just before
          // this line was written.
          await rejectDraftSince(
            ctx,
            manufacturer,
            0,
            event.detail === "followup_2" ? "followup_2" : "followup_1",
          );
        }
        break;
      case "dossier_started": {
        if (event.aiJobId) {
          await cancelJob(ctx, event.aiJobId);
        }
        if (manufacturer) {
          const dossier = await ctx.db
            .query("agentDossiers")
            .withIndex("by_manufacturerId", (q) =>
              q.eq("manufacturerId", manufacturer._id),
            )
            .first();
          if (dossier && dossier.aiJobId === event.aiJobId) {
            await ctx.db.delete("agentDossiers", dossier._id);
          }
        }
        break;
      }
    }
    await ctx.db.patch("agentEvents", event._id, {
      undoneAt: Date.now(),
      undoneBy: admin._id,
    });
    return null;
  },
});
