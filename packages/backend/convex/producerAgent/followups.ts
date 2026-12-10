import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { isSuppressed } from "../manufacturers/admin";
import { draftFollowup } from "../manufacturers/drafts";
import { emailDomain } from "../manufacturers/lib/text";
import { logEvent } from "./journal";

const DAY_MS = 24 * 60 * 60 * 1000;
// The follow-ups come this many days after the first email (ADR 0062); after
// the second, the agent writes no more.
export const FOLLOWUP_1_DAYS = 7;
export const FOLLOWUP_2_DAYS = 21;
// The second also waits this long after the first follow-up went, in case
// it was sent late.
export const BETWEEN_FOLLOWUPS_DAYS = 10;
// First emails older than this get no follow-up: the window has passed.
const LOOK_BACK_DAYS = 60;
// How many sent emails one run reads, and how many follow-ups it drafts.
const READ = 500;
const PER_RUN = 10;

type Step = "followup_1" | "followup_2";

/**
 * The follow-up the firm is due, if any: only while it is "contacted" (no
 * answer, no reply logged, not declined or excluded), unclaimed, the first
 * email still names its recipient, and neither the address nor its domain
 * asked us to stop.
 */
async function dueStep(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  first: Doc<"outreachMessages">,
  messages: Doc<"outreachMessages">[],
  now: number,
): Promise<Step | null> {
  if (
    manufacturer.status !== "contacted" ||
    manufacturer.answeredAt !== undefined ||
    manufacturer.claimStatus === "claimed" ||
    first.recipientErasedAt !== undefined ||
    first.sentAt === undefined
  ) {
    return null;
  }
  const reply = await ctx.db
    .query("producerReplies")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .first();
  if (reply) {
    return null;
  }
  if (first.to) {
    const domain = emailDomain(first.to);
    if (
      (await isSuppressed(ctx, first.to)) ||
      (domain && (await isSuppressed(ctx, `@${domain}`)))
    ) {
      return null;
    }
  }
  const followup1 = messages.find((message) => message.step === "followup_1");
  const followup2 = messages.find((message) => message.step === "followup_2");
  if (followup2) {
    return null;
  }
  const since = now - first.sentAt;
  if (!followup1) {
    return since >= FOLLOWUP_1_DAYS * DAY_MS ? "followup_1" : null;
  }
  if (followup1.status !== "sent" || followup1.sentAt === undefined) {
    return null;
  }
  return since >= FOLLOWUP_2_DAYS * DAY_MS &&
    now - followup1.sentAt >= BETWEEN_FOLLOWUPS_DAYS * DAY_MS
    ? "followup_2"
    : null;
}

/**
 * Drafts the follow-ups that are due, at most a few per run. A follow-up a
 * super admin rejected is never drafted again, and a firm gets at most two.
 */
export async function draftDueFollowups(
  ctx: MutationCtx,
  now: number,
): Promise<number> {
  const sent = await ctx.db
    .query("outreachMessages")
    .withIndex("by_status", (q) => q.eq("status", "sent"))
    .order("desc")
    .take(READ);
  const firsts = sent.filter(
    (message) =>
      message.step === "initial" &&
      (message.sentAt ?? 0) >= now - LOOK_BACK_DAYS * DAY_MS,
  );
  let drafted = 0;
  const seen = new Set<string>();
  for (const first of firsts) {
    if (drafted >= PER_RUN) {
      break;
    }
    if (seen.has(first.manufacturerId)) {
      continue;
    }
    seen.add(first.manufacturerId);
    const manufacturer = await ctx.db.get(
      "manufacturers",
      first.manufacturerId,
    );
    if (!manufacturer) {
      continue;
    }
    const messages = await ctx.db
      .query("outreachMessages")
      .withIndex("by_manufacturerId", (q) =>
        q.eq("manufacturerId", manufacturer._id),
      )
      .order("desc")
      .take(50);
    // Follow up on the latest first email the firm got.
    const latest = messages.find(
      (message) => message.step === "initial" && message.status === "sent",
    );
    if (latest?._id !== first._id) {
      continue;
    }
    const step = await dueStep(ctx, manufacturer, first, messages, now);
    if (!step) {
      continue;
    }
    await draftFollowup(ctx, manufacturer, step, first);
    await logEvent(ctx, {
      kind: "followup_drafted",
      manufacturer,
      detail: step,
    });
    drafted += 1;
  }
  return drafted;
}

/**
 * Takes back the follow-ups not sent yet, once the firm answered: a drafted
 * or approved one would only repeat a question they already answered.
 */
export async function withdrawFollowups(
  ctx: MutationCtx,
  manufacturerId: Doc<"manufacturers">["_id"],
) {
  const messages = await ctx.db
    .query("outreachMessages")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturerId),
    )
    .order("desc")
    .take(50);
  for (const message of messages) {
    if (
      (message.step === "followup_1" || message.step === "followup_2") &&
      (message.status === "draft" || message.status === "approved")
    ) {
      await ctx.db.patch("outreachMessages", message._id, {
        status: "rejected",
      });
    }
  }
}
