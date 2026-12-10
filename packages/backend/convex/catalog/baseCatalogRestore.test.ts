import { describe, expect, setDefaultTimeout, test } from "bun:test";

import { api } from "../_generated/api";
import { normWithCode, publishBaseCatalog, setup } from "../test.helper";

// Publishing six hundred norms in batches, then reading their status, takes
// convex-test longer than bun's five seconds.
setDefaultTimeout(60_000);

describe("publishing a base norm archived in the app", () => {
  test("brings back a norm archived in the app while the code still has it", async () => {
    const t = setup();
    const admin = await publishBaseCatalog(t);
    const [scaffolding] = await normWithCode(t, "DV-SCH-01");
    if (!scaffolding) {
      throw new Error("DV-SCH-01 was not published");
    }
    await admin.as.mutation(api.catalog.norms.archive, {
      normId: scaffolding._id,
    });
    const status = await admin.as.query(api.catalog.baseCatalog.status, {});
    expect(
      status.norms.filter((norm) => norm.state !== "unchanged"),
    ).toMatchObject([{ code: "DV-SCH-01", state: "new" }]);

    await publishBaseCatalog(t, admin);

    const versions = await normWithCode(t, "DV-SCH-01");
    expect(
      versions.map((norm) => [norm.version, norm.status, norm.lineageId]),
    ).toEqual([
      [1, "archived", scaffolding._id],
      [2, "published", scaffolding._id],
    ]);
  });
});
