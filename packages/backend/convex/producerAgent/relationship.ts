import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { query } from "../_generated/server";
import { requireSuperAdmin } from "../lib/roles";
import {
  BETWEEN_FOLLOWUPS_DAYS,
  FOLLOWUP_1_DAYS,
  FOLLOWUP_2_DAYS,
} from "./followups";
import { replyKind } from "./validators";

const DAY_MS = 24 * 60 * 60 * 1000;

const stage = v.union(
  v.literal("found"),
  v.literal("researched"),
  v.literal("drafted"),
  v.literal("contacted"),
  v.literal("talking"),
  v.literal("claimed"),
  v.literal("norms"),
  v.literal("stopped"),
);

// What should happen next with the firm, and who does it: the agent waits
// on a date, a super admin approves or sends, Marius answers himself.
const nextStep = v.union(
  v.literal("research"),
  v.literal("find_contact"),
  v.literal("approve_email"),
  v.literal("send_email"),
  v.literal("approve_answer"),
  v.literal("owner_answers"),
  v.literal("wait_reply"),
  v.literal("wait_last"),
  v.literal("come_back"),
  v.literal("import_norms"),
  v.literal("send_thanks"),
  v.literal("none"),
);

const entry = v.union(
  v.object({ kind: v.literal("found"), at: v.number() }),
  v.object({ kind: v.literal("researched"), at: v.number() }),
  v.object({
    kind: v.literal("email"),
    at: v.number(),
    step: v.string(),
    subject: v.string(),
  }),
  v.object({
    kind: v.literal("reply"),
    at: v.number(),
    replyKind,
    summary: v.string(),
    needsOwner: v.boolean(),
    comeBackAt: v.optional(v.number()),
  }),
  v.object({ kind: v.literal("norms"), at: v.number(), fileName: v.string() }),
);

type Message = Doc<"outreachMessages">;

/** When the next follow-up is due, or null when none will be. */
function followupDueAt(messages: Message[]): number | null {
  const first = messages.find(
    (message) => message.step === "initial" && message.status === "sent",
  );
  if (first?.sentAt === undefined) {
    return null;
  }
  const followup1 = messages.find((message) => message.step === "followup_1");
  const followup2 = messages.find((message) => message.step === "followup_2");
  if (followup2) {
    return null;
  }
  if (!followup1) {
    return first.sentAt + FOLLOWUP_1_DAYS * DAY_MS;
  }
  if (followup1.sentAt === undefined) {
    return null;
  }
  return Math.max(
    first.sentAt + FOLLOWUP_2_DAYS * DAY_MS,
    followup1.sentAt + BETWEEN_FOLLOWUPS_DAYS * DAY_MS,
  );
}

/**
 * The firm's relationship with Devize on one page (ADR 0062): where it
 * stands, the next step and when, and what happened, newest first: found,
 * researched, emails sent, replies as Claude sorted them, norms received.
 */
export const get = query({
  args: { manufacturerId: v.id("manufacturers") },
  returns: v.union(
    v.null(),
    v.object({
      stage,
      next: v.object({ step: nextStep, at: v.optional(v.number()) }),
      timeline: v.array(entry),
    }),
  ),
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const manufacturer = await ctx.db.get("manufacturers", args.manufacturerId);
    if (!manufacturer) {
      return null;
    }
    const [messages, replies, normImports] = await Promise.all([
      ctx.db
        .query("outreachMessages")
        .withIndex("by_manufacturerId", (q) =>
          q.eq("manufacturerId", manufacturer._id),
        )
        .order("desc")
        .take(100),
      ctx.db
        .query("producerReplies")
        .withIndex("by_manufacturerId", (q) =>
          q.eq("manufacturerId", manufacturer._id),
        )
        .order("desc")
        .take(50),
      ctx.db
        .query("normImports")
        .withIndex("by_manufacturerId", (q) =>
          q.eq("manufacturerId", manufacturer._id),
        )
        .order("desc")
        .take(20),
    ]);

    const stopped =
      manufacturer.status === "excluded" || manufacturer.status === "declined";
    const normsIn =
      manufacturer.normsStatus === "received" ||
      manufacturer.status === "norms_received" ||
      normImports.length > 0;
    const open = (step: Message["step"], status: Message["status"]) =>
      messages.some(
        (message) => message.step === step && message.status === status,
      );
    const outreachSteps = ["initial", "followup_1", "followup_2"] as const;

    const stageNow: typeof stage.type = stopped
      ? "stopped"
      : normsIn
        ? "norms"
        : manufacturer.claimStatus === "claimed"
          ? "claimed"
          : manufacturer.status === "replied"
            ? "talking"
            : manufacturer.status === "contacted"
              ? "contacted"
              : messages.some((message) => message.step === "initial")
                ? "drafted"
                : manufacturer.researchedAt !== undefined
                  ? "researched"
                  : "found";

    const latestReply = replies[0];
    const answerSent =
      latestReply !== undefined &&
      messages.some(
        (message) =>
          message.step === "reply" &&
          message.status === "sent" &&
          (message.sentAt ?? 0) >= latestReply._creationTime,
      );
    let next: { step: typeof nextStep.type; at?: number } = { step: "none" };
    if (stopped) {
      next = { step: "none" };
    } else if (open("reply", "draft")) {
      next = { step: "approve_answer" };
    } else if (latestReply?.needsOwner && !answerSent) {
      next = { step: "owner_answers" };
    } else if (outreachSteps.some((step) => open(step, "draft"))) {
      next = { step: "approve_email" };
    } else if (
      outreachSteps.some((step) => open(step, "approved")) ||
      open("reply", "approved")
    ) {
      next = { step: "send_email" };
    } else if (latestReply?.kind === "later") {
      next = { step: "come_back", at: latestReply.comeBackAt };
    } else if (latestReply?.kind === "norms_sent" && !normsIn) {
      next = { step: "import_norms" };
    } else if (
      normsIn &&
      manufacturer.claimStatus !== "claimed" &&
      !messages.some((message) => message.step === "thanks")
    ) {
      next = { step: "send_thanks" };
    } else if (manufacturer.status === "contacted") {
      const due = followupDueAt(messages);
      next =
        due === null ? { step: "wait_last" } : { step: "wait_reply", at: due };
    } else if (manufacturer.researchedAt === undefined) {
      next = { step: "research" };
    } else if (!messages.some((message) => message.step === "initial")) {
      next = { step: "find_contact" };
    }

    const timeline: (typeof entry.type)[] = [
      { kind: "found", at: manufacturer._creationTime },
    ];
    if (manufacturer.researchedAt !== undefined) {
      timeline.push({ kind: "researched", at: manufacturer.researchedAt });
    }
    for (const message of messages) {
      if (message.status === "sent" && message.sentAt !== undefined) {
        timeline.push({
          kind: "email",
          at: message.sentAt,
          step: message.step,
          subject: message.subject,
        });
      }
    }
    for (const reply of replies) {
      timeline.push({
        kind: "reply",
        at: reply._creationTime,
        replyKind: reply.kind,
        summary: reply.summary,
        needsOwner: reply.needsOwner,
        ...(reply.comeBackAt !== undefined
          ? { comeBackAt: reply.comeBackAt }
          : {}),
      });
    }
    for (const normImport of normImports) {
      timeline.push({
        kind: "norms",
        at: normImport._creationTime,
        fileName: normImport.fileName,
      });
    }
    timeline.sort((a, b) => b.at - a.at);
    return { stage: stageNow, next, timeline: timeline.slice(0, 60) };
  },
});
