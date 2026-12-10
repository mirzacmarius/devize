import { describe, expect, setDefaultTimeout, test } from "bun:test";

import { api } from "../_generated/api";
import { firmOwner, publishBaseCatalog, setup } from "../test.helper";
import { baseNorms } from "./baseNorms";

// Publishing six hundred norms in batches, then reading their status, takes
// convex-test longer than bun's five seconds.
setDefaultTimeout(60_000);

describe("using the published base catalog", () => {
  test("shares one catalog resource among the norms that consume it", async () => {
    const t = setup();
    await publishBaseCatalog(t);
    const resources = await t.run(
      async (ctx) =>
        await ctx.db
          .query("resources")
          .withIndex("by_organizationId_and_kind_and_nameKey", (q) =>
            q
              .eq("organizationId", undefined)
              .eq("kind", "labor")
              .eq("nameKey", "muncitor necalificat"),
          )
          .collect(),
    );
    expect(resources).toHaveLength(1);
    expect(resources[0]).toMatchObject({
      unit: "ora",
      referencePrice: 28,
      visibility: "public",
    });
  });

  test("lets firms find the base norms and price them in a Deviz", async () => {
    const t = setup();
    await publishBaseCatalog(t);
    const ana = await firmOwner(t, "Ana");
    const found = await ana.as.query(api.catalog.norms.search, {
      organizationId: ana.organizationId,
      text: "faianta",
      limit: 50,
    });
    const tiling = found.find((norm) => norm.code === "DV-PLC-01");
    if (!tiling) {
      throw new Error("The search did not find DV-PLC-01");
    }
    expect(tiling).toMatchObject({ source: "base", verified: true });

    const estimateId = await ana.as.mutation(api.estimates.estimates.create, {
      organizationId: ana.organizationId,
      title: "Baie",
    });
    const lineItemId = await ana.as.mutation(
      api.estimates.lineItems.addFromNorm,
      { estimateId, normId: tiling._id, quantity: 20 },
    );
    const lineItem = await t.run(
      async (ctx) => await ctx.db.get("lineItems", lineItemId),
    );
    expect(
      lineItem?.resources.every((row) => row.priceSource === "reference"),
    ).toBe(true);
    // 1.07 mp of tiles at 45 lei, 4.5 kg of adhesive at 1.6, 0.4 kg of grout
    // at 6 and 0.3 m of trim at 4, plus 2% small materials.
    expect(lineItem?.unitCost.material).toBe(60.13);
    expect(lineItem?.laborHours).toBe(1.25);
  });

  test("lists one category's published norms by code, from the codes alone", async () => {
    const t = setup();
    await publishBaseCatalog(t);
    const ana = await firmOwner(t, "Ana");
    const masonry = await ana.as.query(api.catalog.norms.listBaseCategory, {
      category: "zid",
    });
    expect(masonry.length).toBe(
      baseNorms.filter((norm) => norm.category === "Zidărie").length,
    );
    expect(masonry.map((norm) => norm.code)).toEqual(
      baseNorms
        .filter((norm) => norm.category === "Zidărie")
        .map((norm) => norm.code),
    );
    expect(masonry.every((norm) => norm.source === "base")).toBe(true);
    const byName = await ana.as.query(api.catalog.norms.listBaseCategory, {
      category: "Schele",
    });
    expect(byName.map((norm) => norm.code)).toContain("DV-SCH-01");
    await expect(
      ana.as.query(api.catalog.norms.listBaseCategory, { category: "nope" }),
    ).rejects.toThrow();
  });
});
