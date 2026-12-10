import { describe, expect, setDefaultTimeout, test } from "bun:test";

import { api } from "../_generated/api";
import { normWithCode, publishBaseCatalog, setup } from "../test.helper";
import { baseNorms } from "./baseNorms";

// Publishing six hundred norms in batches, then reading their status, takes
// convex-test longer than bun's five seconds.
setDefaultTimeout(60_000);

describe("publishing a changed base norm", () => {
  test("publishes a changed norm as a new version that supersedes the old one", async () => {
    const t = setup();
    const admin = await publishBaseCatalog(t);
    // Someone changed the published version, so the code now differs from it.
    const [published] = await normWithCode(t, "DV-ZUG-01");
    await t.run(async (ctx) => {
      if (!published) {
        throw new Error("DV-ZUG-01 was not published");
      }
      await ctx.db.patch("norms", published._id, { title: "Zugrăveli" });
    });
    const status = await admin.as.query(api.catalog.baseCatalog.status, {});
    expect(
      status.norms.filter((norm) => norm.state !== "unchanged"),
    ).toMatchObject([{ code: "DV-ZUG-01", state: "changed", version: 1 }]);

    await publishBaseCatalog(t, admin);

    const versions = await normWithCode(t, "DV-ZUG-01");
    expect(
      versions.map((norm) => [norm.version, norm.status, norm.lineageId]),
    ).toEqual([
      [1, "superseded", published?._id],
      [2, "published", published?._id],
    ]);
    const painting = baseNorms.find((norm) => norm.code === "DV-ZUG-01");
    expect(versions[1]?.title).toBe(painting?.title ?? "");
  });
});
