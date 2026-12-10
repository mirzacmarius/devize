import { type Infer, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { query } from "../_generated/server";
import { requireSuperAdmin } from "../lib/roles";
import { spendSinceUsd } from "./settings";

// Enough for every Producător Devize will write to for a long while; past
// it the counts say they are partial.
const MAX_FIRMS = 500;
const MAX_SENT = 2000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// The emails a reply can answer: the first and its two follow-ups. A thank-you
// or an answer goes to a firm that already wrote.
const askingSteps = new Set<Doc<"outreachMessages">["step"]>([
  "initial",
  "followup_1",
  "followup_2",
]);

// What happened in one week: Producători added, researched, written to and
// answering, and what the agent's AI work cost.
const week = v.object({
  found: v.number(),
  researched: v.number(),
  sent: v.number(),
  replied: v.number(),
  spentUsd: v.number(),
});
type Week = Infer<typeof week>;

const emailRow = v.object({
  step: v.union(
    v.literal("initial"),
    v.literal("followup_1"),
    v.literal("followup_2"),
  ),
  // The first email's variant; follow-ups are counted together.
  variant: v.optional(v.union(v.literal("A"), v.literal("B"))),
  sent: v.number(),
  replied: v.number(),
});

/**
 * How far the Producători got, from found to norms published, how many
 * firms answered each email, and the last 7 days against the 7 before them
 * (ADR 0058). A firm's answer counts for the last email it got before it
 * answered.
 */
export const summary = query({
  args: { now: v.number() },
  returns: v.object({
    found: v.number(),
    byAgent: v.number(),
    researched: v.number(),
    contacted: v.number(),
    replied: v.number(),
    claimed: v.number(),
    published: v.number(),
    emails: v.array(emailRow),
    weeks: v.object({ current: week, previous: week }),
    partial: v.boolean(),
  }),
  handler: async (ctx, args) => {
    await requireSuperAdmin(ctx);
    const weekStart = args.now - WEEK_MS;
    const previousStart = args.now - 2 * WEEK_MS;
    const empty = (): Week => ({
      found: 0,
      researched: 0,
      sent: 0,
      replied: 0,
      spentUsd: 0,
    });
    const weeks = { current: empty(), previous: empty() };
    // The week a moment falls in, if one of the two. The current week takes
    // what happens while the page stays open too.
    const weekOf = (at: number | undefined) =>
      at === undefined || at < previousStart
        ? undefined
        : at >= weekStart
          ? weeks.current
          : weeks.previous;
    const firms = await ctx.db.query("manufacturers").take(MAX_FIRMS + 1);
    const sent = await ctx.db
      .query("outreachMessages")
      .withIndex("by_status", (q) => q.eq("status", "sent"))
      .take(MAX_SENT + 1);
    const discoveries = await ctx.db
      .query("agentDiscoveries")
      .take(MAX_FIRMS + 1);
    const partial =
      firms.length > MAX_FIRMS ||
      sent.length > MAX_SENT ||
      discoveries.length > MAX_FIRMS;
    const foundByAgent = new Set<Id<"manufacturers">>(
      discoveries.map((row) => row.manufacturerId),
    );

    const sentByFirm = new Map<
      Id<"manufacturers">,
      Doc<"outreachMessages">[]
    >();
    for (const message of sent.slice(0, MAX_SENT)) {
      if (!askingSteps.has(message.step) || message.sentAt === undefined) {
        continue;
      }
      const sentWeek = weekOf(message.sentAt);
      if (sentWeek) {
        sentWeek.sent += 1;
      }
      const list = sentByFirm.get(message.manufacturerId) ?? [];
      list.push(message);
      sentByFirm.set(message.manufacturerId, list);
    }

    const counts = {
      found: 0,
      byAgent: 0,
      researched: 0,
      contacted: 0,
      replied: 0,
      claimed: 0,
      published: 0,
    };
    const emails = new Map<string, Infer<typeof emailRow>>();
    const tally = (
      message: Doc<"outreachMessages">,
      field: "sent" | "replied",
    ) => {
      const step = message.step as Infer<typeof emailRow>["step"];
      const variant = step === "initial" ? message.variant : undefined;
      const key = `${step}:${variant ?? ""}`;
      const row = emails.get(key) ?? { step, variant, sent: 0, replied: 0 };
      row[field] += 1;
      emails.set(key, row);
    };

    for (const firm of firms.slice(0, MAX_FIRMS)) {
      counts.found += 1;
      const foundWeek = weekOf(firm._creationTime);
      if (foundWeek) {
        foundWeek.found += 1;
      }
      const researchedWeek = weekOf(firm.researchedAt);
      if (researchedWeek) {
        researchedWeek.researched += 1;
      }
      const repliedWeek = weekOf(firm.answeredAt);
      if (repliedWeek) {
        repliedWeek.replied += 1;
      }
      if (foundByAgent.has(firm._id)) {
        counts.byAgent += 1;
      }
      if (firm.researchedAt !== undefined) {
        counts.researched += 1;
      }
      if (firm.claimStatus === "claimed") {
        counts.claimed += 1;
      }
      // Only norms imported or written by the firm reach the catalog under
      // its name, so other firms can't have any published.
      if (firm.normsStatus === "received" || firm.claimStatus === "claimed") {
        const norm = await ctx.db
          .query("norms")
          .withIndex("by_manufacturerId_and_status_and_code", (q) =>
            q.eq("manufacturerId", firm._id).eq("status", "published"),
          )
          .first();
        if (norm) {
          counts.published += 1;
        }
      }

      const messages = (sentByFirm.get(firm._id) ?? []).sort(
        (a, b) => (a.sentAt ?? 0) - (b.sentAt ?? 0),
      );
      if (!messages.some((message) => message.step === "initial")) {
        continue;
      }
      counts.contacted += 1;
      for (const message of messages) {
        tally(message, "sent");
      }
      // The firm answered after we wrote: the last email before it gets it.
      const answeredAt = firm.answeredAt;
      if (answeredAt === undefined) {
        continue;
      }
      const answered = messages.filter(
        (message) => (message.sentAt ?? 0) <= answeredAt,
      );
      const last = answered.at(-1);
      if (last) {
        counts.replied += 1;
        tally(last, "replied");
      }
    }

    const order = [
      "initial:A",
      "initial:B",
      "initial:",
      "followup_1:",
      "followup_2:",
    ];
    weeks.current.spentUsd = await spendSinceUsd(ctx, weekStart);
    weeks.previous.spentUsd = await spendSinceUsd(
      ctx,
      previousStart,
      weekStart,
    );
    return {
      ...counts,
      weeks,
      emails: [...emails.entries()]
        .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
        .map(([, row]) => row),
      partial,
    };
  },
});
