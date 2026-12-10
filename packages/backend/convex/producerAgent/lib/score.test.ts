import { describe, expect, test } from "bun:test";
import { priorityOf, type ScoreInput } from "./score";

const base: ScoreInput = {
  status: "new",
  normsStatus: "unknown",
  claimStatus: "unclaimed",
  researched: false,
  existingNorms: 0,
  technicalDocs: 0,
  declaredConsumption: 0,
  retailers: 0,
  companyContacts: 0,
  forms: 0,
  suppressed: false,
  publishedNorms: false,
  demand: { resourceFirms: 0, searchFirms: 0 },
};

describe("priorityOf", () => {
  test("leaves alone a firm that declined, was excluded or asked to stop", () => {
    expect(priorityOf({ ...base, status: "declined" })).toEqual({
      score: 0,
      parts: [],
      blocked: "declined",
    });
    expect(priorityOf({ ...base, status: "excluded" }).blocked).toBe(
      "excluded",
    );
    expect(priorityOf({ ...base, suppressed: true }).blocked).toBe(
      "suppressed",
    );
  });

  test("weighs contractors' demand most, up to its caps", () => {
    const low = priorityOf(base).score;
    const wanted = priorityOf({
      ...base,
      demand: { resourceFirms: 2, searchFirms: 3 },
    });
    expect(wanted.score).toBe(low + 10 + 12);
    expect(wanted.parts).toContainEqual({
      code: "resource_firms",
      points: 10,
      detail: "2",
    });
    const capped = priorityOf({
      ...base,
      demand: { resourceFirms: 50, searchFirms: 50 },
    });
    expect(capped.score).toBe(low + 25 + 20);
  });

  test("prefers a researched firm with norms, data sheets and an address", () => {
    const ready = priorityOf({
      ...base,
      researched: true,
      normsStatus: "existing",
      existingNorms: 1,
      technicalDocs: 4,
      declaredConsumption: 2,
      retailers: 3,
      companyContacts: 1,
      sizeBand: "large",
    });
    // 15 norms + 8 sheets + 3 consumptions + 4 stores + 15 size + 10 address
    expect(ready.score).toBe(55);
    const unreachable = priorityOf({ ...base, researched: true });
    expect(unreachable.parts).toContainEqual({
      code: "no_contact",
      points: -10,
    });
  });

  test("ranks a distributor and a firm already in the catalog lower", () => {
    const producer = priorityOf({ ...base, kind: "producer" }).score;
    expect(priorityOf({ ...base, kind: "distributor" }).score).toBe(
      producer - 8,
    );
    expect(
      priorityOf({
        ...base,
        demand: { resourceFirms: 5, searchFirms: 0 },
        publishedNorms: true,
      }).score,
    ).toBe(producer + 25 - 20);
  });

  test("stays between 0 and 100", () => {
    expect(
      priorityOf({
        ...base,
        researched: true,
        kind: "distributor",
        sizeBand: "small",
        publishedNorms: true,
        claimStatus: "claimed",
      }).score,
    ).toBe(0);
  });
});
