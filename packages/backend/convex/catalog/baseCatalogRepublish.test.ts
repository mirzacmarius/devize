import { describe, expect, setDefaultTimeout, test } from "bun:test";

import { publishBaseCatalog, setup } from "../test.helper";
import { baseNorms } from "./baseNorms";

// Publishing six hundred norms in batches, then reading their status, takes
// convex-test longer than bun's five seconds.
setDefaultTimeout(60_000);

describe("publishing the base catalog again", () => {
  test("leaves unchanged norms alone when published again", async () => {
    const t = setup();
    const admin = await publishBaseCatalog(t);
    await publishBaseCatalog(t, admin);

    const norms = await t.run(
      async (ctx) => await ctx.db.query("norms").collect(),
    );
    expect(norms).toHaveLength(baseNorms.length);
    expect(norms.every((norm) => norm.version === 1)).toBe(true);
  });

  test("keeps the reference price a shared resource already has", async () => {
    const t = setup();
    await t.run(async (ctx) => {
      await ctx.db.insert("resources", {
        kind: "labor",
        name: "Zidar",
        nameKey: "zidar",
        unit: "ora",
        visibility: "public",
      });
      await ctx.db.insert("resources", {
        kind: "labor",
        name: "Faianțar",
        nameKey: "faiantar",
        unit: "ora",
        visibility: "public",
        referencePrice: 45,
      });
    });
    await publishBaseCatalog(t);
    const prices = await t.run(async (ctx) => {
      const rows = await ctx.db.query("resources").collect();
      return rows
        .filter((row) => row.name === "Zidar" || row.name === "Faianțar")
        .map((row) => [row.name, row.referencePrice]);
    });
    expect(prices).toEqual([
      ["Zidar", 35],
      ["Faianțar", 45],
    ]);
  });
});
