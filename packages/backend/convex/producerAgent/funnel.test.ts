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
      someone.as.query(api.producerAgent.funnel.summary, {}),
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

    const funnel = await boss.as.query(api.producerAgent.funnel.summary, {});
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
});
