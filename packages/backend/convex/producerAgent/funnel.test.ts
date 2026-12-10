import { describe, expect, test } from "bun:test";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { insertManufacturer } from "../manufacturers/test.helper";
import { setup, signIn, type TestConvex } from "../test.helper";

// Made-up producers and addresses only.

const DAY = 24 * 60 * 60 * 1000;

async function sent(
  t: TestConvex,
  adminId: Id<"users">,
  manufacturerId: Id<"manufacturers">,
  sentAt: number,
  step: Doc<"outreachMessages">["step"],
  variant?: "A" | "B",
) {
  await t.run(async (ctx) => {
    await ctx.db.insert("outreachMessages", {
      manufacturerId,
      step,
      variant,
      status: "sent",
      to: "office@firma.example",
      subject: "Normele de deviz în Devize",
      body: "Bună ziua, ...",
      vars: {
        firm: "Firma",
        mainProducts: "adezivi",
        address: "office@firma.example",
        addressSourceUrl: "https://www.firma.example/contact",
      },
      issues: [],
      edited: false,
      updatedAt: sentAt,
      sentAt,
      sentBy: adminId,
      toSetAt: sentAt,
    });
  });
}

describe("the funnel", () => {
  test("is for super admins only", async () => {
    const t = setup();
    const someone = await signIn(t, { name: "Ion" });
    await expect(
      someone.as.query(api.producerAgent.funnel.summary, { now: Date.now() }),
    ).rejects.toThrow();
  });

  test("counts each stage and gives a reply to the last email before it", async () => {
    const t = setup();
    const boss = await signIn(t, { name: "Admin", superadmin: true });
    const start = Date.now() - 60 * DAY;
    const firm = (name: string, fields: Partial<Doc<"manufacturers">> = {}) =>
      insertManufacturer(t, boss.userId, {
        name,
        nameKey: name.toLowerCase(),
        status: "new",
        normsStatus: "unknown",
        ...fields,
      });

    // Found, never researched.
    await firm("Alfa");
    // Researched and written to with A, never answered.
    const beta = await firm("Beta", {
      status: "contacted",
      researchedAt: start,
    });
    await sent(t, boss.userId, beta, start + DAY, "initial", "A");
    await sent(t, boss.userId, beta, start + 8 * DAY, "followup_1");
    // Written to with B, answered after the first follow-up.
    const gama = await firm("Gama", {
      status: "replied",
      researchedAt: start,
      answeredAt: start + 10 * DAY,
    });
    await sent(t, boss.userId, gama, start + DAY, "initial", "B");
    await sent(t, boss.userId, gama, start + 8 * DAY, "followup_1");
    // Answered the first email, claimed its profile and published norms.
    const delta = await firm("Delta", {
      status: "norms_received",
      normsStatus: "received",
      claimStatus: "claimed",
      researchedAt: start,
      answeredAt: start + 2 * DAY,
    });
    await sent(t, boss.userId, delta, start + DAY, "initial", "B");
    await t.run(async (ctx) => {
      const run = await ctx.db.insert("agentDiscoveryRuns", {
        aiJobId: await ctx.db.insert("aiJobs", {
          kind: "producer_discovery",
          status: "succeeded",
          model: "claude-opus-5-5",
          createdBy: boss.userId,
        }),
        category: "adezivi",
      });
      await ctx.db.insert("agentDiscoveries", {
        manufacturerId: delta,
        runId: run,
        category: "adezivi",
        kind: "producer",
        hasDatasheets: true,
        reason: "Face adezivi pentru gresie.",
        sources: [],
      });
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("norms", {
        source: "manufacturer",
        visibility: "public",
        manufacturerId: delta,
        code: "DL-01",
        title: "Lipire gresie cu adeziv de test",
        unit: "mp",
        searchText: "dl-01 lipire gresie",
        version: 1,
        status: "published",
        createdBy: boss.userId,
        updatedAt: start,
      });
    });

    const funnel = await boss.as.query(api.producerAgent.funnel.summary, {
      now: Date.now(),
    });
    expect(funnel).toMatchObject({
      found: 4,
      byAgent: 1,
      researched: 3,
      contacted: 3,
      replied: 2,
      claimed: 1,
      published: 1,
      partial: false,
    });
    expect(funnel.emails).toEqual([
      { step: "initial", variant: "A", sent: 1, replied: 0 },
      { step: "initial", variant: "B", sent: 2, replied: 1 },
      { step: "followup_1", sent: 2, replied: 1 },
    ]);
  });

  test("compares the last 7 days with the 7 before them", async () => {
    const t = setup();
    const boss = await signIn(t, { name: "Admin", superadmin: true });
    const now = Date.now();
    const firm = (name: string, fields: Partial<Doc<"manufacturers">> = {}) =>
      insertManufacturer(t, boss.userId, {
        name,
        nameKey: name.toLowerCase(),
        status: "contacted",
        normsStatus: "unknown",
        ...fields,
      });

    // Both added today; one researched this week, one the week before, and
    // the second answered this week.
    const alfa = await firm("Alfa", { researchedAt: now - 2 * DAY });
    const beta = await firm("Beta", {
      researchedAt: now - 10 * DAY,
      answeredAt: now - DAY,
    });
    await sent(t, boss.userId, alfa, now - 3 * DAY, "initial", "A");
    await sent(t, boss.userId, beta, now - 9 * DAY, "initial", "B");
    // Too old for either week.
    await sent(t, boss.userId, beta, now - 20 * DAY, "followup_1");
    await t.run(async (ctx) => {
      await ctx.db.insert("aiJobs", {
        kind: "manufacturer_research",
        status: "succeeded",
        model: "claude-opus-5-5",
        createdBy: boss.userId,
        costUsd: 0.25,
      });
      // Not the agent's work.
      await ctx.db.insert("aiJobs", {
        kind: "estimate_proposal",
        status: "succeeded",
        model: "claude-opus-5-5",
        createdBy: boss.userId,
        costUsd: 3,
      });
    });

    const funnel = await boss.as.query(api.producerAgent.funnel.summary, {
      now: Date.now(),
    });
    expect(funnel.weeks).toEqual({
      current: { found: 2, researched: 1, sent: 1, replied: 1, spentUsd: 0.25 },
      previous: { found: 0, researched: 1, sent: 1, replied: 0, spentUsd: 0 },
    });
  });
});
