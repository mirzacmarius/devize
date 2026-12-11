import { describe, expect, test } from "bun:test";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { claimedProducer } from "../producers/test.helper";
import { setup, signIn, type TestConvex } from "../test.helper";

// A made-up sample norm, as the agent would write it from a data sheet.
// Never use a real producer's norms: they are copyrighted and the repository
// is public.

async function readyDossier(
  t: TestConvex,
  manufacturerId: Id<"manufacturers">,
) {
  return await t.run(
    async (ctx) =>
      await ctx.db.insert("agentDossiers", {
        manufacturerId,
        status: "ready",
        datasheet: {
          title: "Fișă tehnică Termo Test Placă 100",
          url: "https://www.termotest.example/fisa-placa-100.pdf",
        },
        norm: {
          product: { name: "Termo Test Placă 100" },
          norm: {
            code: "TT-01A01",
            title: "Placare cu Termo Test Placă 100",
            unit: "mp",
          },
          resources: [
            {
              kind: "material",
              name: "Termo Test Placă 100",
              unit: "mp",
              quantity: 1.05,
              note: "p. 2",
            },
            {
              kind: "labor",
              name: "Montator",
              unit: "ore",
              quantity: 0.4,
            },
          ],
          sourcePages: [2],
          conditions: [],
          checks: ["Verificați pierderile la tăiere."],
        },
        demand: { resourceFirms: 0, searchFirms: 0, searches: 0 },
        updatedAt: Date.now(),
      }),
  );
}

describe("the sample norm after a claim", () => {
  test("is offered only to the producer's own people", async () => {
    const t = setupClaimed();
    const { admin, ana, manufacturerId } = await t.claimed;
    await readyDossier(t.t, manufacturerId);
    const someone = await signIn(t.t, { name: "Ion" });

    expect(
      await someone.as.query(api.producerAgent.onboarding.sample, {
        manufacturerId,
      }),
    ).toBeNull();
    expect(
      await admin.as.query(api.producerAgent.onboarding.sample, {
        manufacturerId,
      }),
    ).toBeNull();
    await expect(
      admin.as.mutation(api.producerAgent.onboarding.startFromSample, {
        manufacturerId,
      }),
    ).rejects.toThrow();
    expect(
      await ana.as.query(api.producerAgent.onboarding.sample, {
        manufacturerId,
      }),
    ).toMatchObject({
      title: "Placare cu Termo Test Placă 100",
      unit: "mp",
      resources: 2,
      draftId: null,
    });
  });

  test("becomes a draft of the producer's, once, under a free code", async () => {
    const t = setupClaimed();
    const { ana, manufacturerId } = await t.claimed;
    await readyDossier(t.t, manufacturerId);

    const normId = await ana.as.mutation(
      api.producerAgent.onboarding.startFromSample,
      { manufacturerId },
    );
    const norm = await t.t.run(
      async (ctx) => await ctx.db.get("norms", normId),
    );
    expect(norm).toMatchObject({
      source: "manufacturer",
      manufacturerId,
      status: "draft",
      createdBy: ana.userId,
      title: "Placare cu Termo Test Placă 100",
      sourcePages: [2],
    });
    // The published TT-01A01 keeps its code.
    expect(norm?.code).toBe("TT-01A01-2");
    expect(
      await ana.as.mutation(api.producerAgent.onboarding.startFromSample, {
        manufacturerId,
      }),
    ).toBe(normId);
    expect(
      await ana.as.query(api.producerAgent.onboarding.sample, {
        manufacturerId,
      }),
    ).toMatchObject({ draftId: normId });

    const events = await t.t.run(
      async (ctx) =>
        await ctx.db
          .query("agentEvents")
          .withIndex("by_kind", (q) => q.eq("kind", "sample_used"))
          .collect(),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ manufacturerId, userId: ana.userId });
  });

  test("is not offered without a ready dossier", async () => {
    const t = setupClaimed();
    const { ana, manufacturerId } = await t.claimed;
    expect(
      await ana.as.query(api.producerAgent.onboarding.sample, {
        manufacturerId,
      }),
    ).toBeNull();
    await expect(
      ana.as.mutation(api.producerAgent.onboarding.startFromSample, {
        manufacturerId,
      }),
    ).rejects.toThrow();
  });
});

function setupClaimed() {
  const t = setup();
  return { t, claimed: claimedProducer(t) };
}
