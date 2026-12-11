import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internalMutation, query } from "../_generated/server";
import { createJob, failJob, finishJob, startJob, withUsage } from "../ai/jobs";
import { aiModel } from "../ai/models";
import { aiUsage } from "../ai/validators";
import { romanianDate } from "../lib/dates";
import { requireSuperAdmin } from "../lib/roles";
import { isSuppressed } from "../manufacturers/admin";
import { draftAnswer } from "../manufacturers/drafts";
import { isEmail, normalizeEmail } from "../manufacturers/lib/text";
import { withdrawFollowups } from "./followups";
import { logEvent } from "./journal";
import { replyKind } from "./validators";

// A reply is sorted in one action that a super admin calls with the text
// pasted from their mailbox (ADR 0062). The text and its sender's address
// reach the model and these mutations as arguments, never the scheduler or a
// table, so nothing keeps them; only what Claude made of the reply stays.

// The firm's status moves to "replied" from these; one further along keeps
// its own.
const beforeReply = new Set(["new", "review", "approved", "contacted"]);

/**
 * Starts sorting a reply: checks the caller is a super admin, opens the job
 * that records its cost, and returns what the model reads besides the reply:
 * the firm's name and the last email we sent it.
 */
export const begin = internalMutation({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.object({
    jobId: v.id("aiJobs"),
    model: v.string(),
    firm: v.string(),
    today: v.string(),
    ourEmail: v.optional(v.object({ subject: v.string(), body: v.string() })),
  }),
  handler: async (ctx, args) => {
    const admin = await requireSuperAdmin(ctx);
    const manufacturer = await ctx.db.get("manufacturers", args.manufacturerId);
    if (!manufacturer) {
      throw new ConvexError({ code: "not_found" });
    }
    const model = aiModel();
    const jobId = await createJob(ctx, {
      kind: "producer_reply",
      model,
      manufacturerId: manufacturer._id,
      createdBy: admin._id,
    });
    await startJob(ctx, jobId);
    const messages = await ctx.db
      .query("outreachMessages")
      .withIndex("by_manufacturerId", (q) =>
        q.eq("manufacturerId", manufacturer._id),
      )
      .order("desc")
      .take(50);
    const last = messages.find(
      (message) => message.status === "sent" && message.step !== "thanks",
    );
    return {
      jobId,
      model,
      firm: manufacturer.displayName ?? manufacturer.name,
      today: romanianDate(Date.now()),
      ...(last ? { ourEmail: { subject: last.subject, body: last.body } } : {}),
    };
  },
});

/** Notes that the firm answered, as setting its status to replied does. */
async function markAnswered(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  now: number,
) {
  await ctx.db.patch("manufacturers", manufacturer._id, {
    ...(beforeReply.has(manufacturer.status)
      ? { status: "replied" as const }
      : {}),
    ...(manufacturer.answeredAt === undefined ? { answeredAt: now } : {}),
    lastAnsweredAt: now,
  });
}

/**
 * "Stop": the address it came from (or, without one, where our first email
 * went) joins the suppression list, emails not sent yet are taken back, and
 * the firm counts as declined. The daily erasure then deletes the address
 * from its records (ADR 0043), started now for this firm.
 */
async function stopWriting(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  from: string | undefined,
  adminId: Id<"users">,
) {
  const messages = await ctx.db
    .query("outreachMessages")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .order("desc")
    .take(50);
  const address =
    from ??
    messages.find(
      (message) => message.step === "initial" && message.status === "sent",
    )?.to;
  if (address && isEmail(address)) {
    const value = normalizeEmail(address);
    if (!(await isSuppressed(ctx, value))) {
      await ctx.db.insert("suppressionList", {
        value,
        reason: "stop",
        manufacturerId: manufacturer._id,
        addedBy: adminId,
      });
    }
  }
  for (const message of messages) {
    if (message.status === "draft" || message.status === "approved") {
      await ctx.db.patch("outreachMessages", message._id, {
        status: "rejected",
      });
    }
  }
  if (manufacturer.status !== "excluded") {
    await ctx.db.patch("manufacturers", manufacturer._id, {
      status: "declined",
    });
  }
  await ctx.scheduler.runAfter(0, internal.manufacturers.retention.review, {
    manufacturerId: manufacturer._id,
  });
}

/**
 * Saves what Claude made of a reply and acts on it: any answer but an
 * automatic one withdraws the follow-ups; the firm counts as answered, or as
 * declined; "stop" suppresses the address; and an answer Claude drafted
 * waits for approval like every email. The answer to a firm that is
 * interested or asks links to its presentation, and an interested one's to
 * claiming its profile.
 */
export const save = internalMutation({
  args: {
    jobId: v.id("aiJobs"),
    usage: aiUsage,
    from: v.optional(v.string()),
    reply: v.object({
      kind: replyKind,
      summary: v.string(),
      comeBackAt: v.optional(v.number()),
      needsOwner: v.boolean(),
      answer: v.optional(v.string()),
    }),
  },
  returns: v.union(
    v.null(),
    v.object({
      replyId: v.id("producerReplies"),
      kind: replyKind,
      answerId: v.optional(v.id("outreachMessages")),
    }),
  ),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("aiJobs", args.jobId);
    if (!job) {
      return null;
    }
    if (job.status !== "running") {
      await ctx.db.patch("aiJobs", job._id, withUsage(job, args.usage));
      return null;
    }
    const manufacturer = job.manufacturerId
      ? await ctx.db.get("manufacturers", job.manufacturerId)
      : null;
    if (!manufacturer || !job.createdBy) {
      await failJob(ctx, job, "not_found", args.usage);
      return null;
    }
    const adminId = job.createdBy;
    const now = Date.now();
    const from =
      args.from && isEmail(args.from) ? normalizeEmail(args.from) : undefined;
    const { kind } = args.reply;

    if (kind !== "auto_reply") {
      await withdrawFollowups(ctx, manufacturer._id);
    }
    if (kind === "stop") {
      await stopWriting(ctx, manufacturer, from, adminId);
    } else if (kind === "declined") {
      if (manufacturer.status !== "excluded") {
        await ctx.db.patch("manufacturers", manufacturer._id, {
          status: "declined",
        });
      }
    } else if (kind !== "auto_reply") {
      await markAnswered(ctx, manufacturer, now);
    }

    const answerId =
      args.reply.answer && kind !== "stop" && kind !== "declined"
        ? await draftAnswer(ctx, manufacturer, {
            to: from,
            answer: args.reply.answer,
            // Devize presents itself only to a firm that showed interest or
            // asked (ADR 0058); an interested one can claim its profile.
            ...(kind === "interested" || kind === "question"
              ? {
                  present: { createdBy: adminId, claim: kind === "interested" },
                }
              : {}),
          })
        : undefined;
    const replyId = await ctx.db.insert("producerReplies", {
      manufacturerId: manufacturer._id,
      kind,
      summary: args.reply.summary,
      comeBackAt: args.reply.comeBackAt,
      needsOwner: args.reply.needsOwner,
      answerId,
      aiJobId: job._id,
      loggedBy: adminId,
    });
    await logEvent(ctx, {
      kind: "reply_logged",
      manufacturer,
      userId: adminId,
      aiJobId: job._id,
      detail: kind,
    });
    await finishJob(ctx, job._id, {
      status: "succeeded",
      usage: args.usage,
      result: { kind },
    });
    return { replyId, kind, ...(answerId ? { answerId } : {}) };
  },
});

export const fail = internalMutation({
  args: { jobId: v.id("aiJobs"), error: v.string(), usage: aiUsage },
  returns: v.null(),
  handler: async (ctx, args) => {
    const job = await ctx.db.get("aiJobs", args.jobId);
    if (!job) {
      return null;
    }
    if (job.status !== "queued" && job.status !== "running") {
      await ctx.db.patch("aiJobs", job._id, withUsage(job, args.usage));
      return null;
    }
    await failJob(ctx, job, args.error, args.usage);
    return null;
  },
});

/** The firm's replies as Claude sorted them, newest first. */
export const list = query({
  args: { manufacturerId: v.id("manufacturers") },
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    return await ctx.db
      .query("producerReplies")
      .withIndex("by_manufacturerId", (q) =>
        q.eq("manufacturerId", args.manufacturerId),
      )
      .order("desc")
      .take(50);
  },
});
