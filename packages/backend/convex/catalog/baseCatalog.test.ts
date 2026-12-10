import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { api } from "../_generated/api";
import { isKnownUnit, isPercentUnit, normalizeUnit } from "../lib/text";
import {
  firmOwner,
  normWithCode,
  publishBaseCatalog,
  setup,
  signIn,
} from "../test.helper";
import { BASE_EDITION, baseCategories, baseNorms } from "./baseNorms";
import { validateResources } from "./resourceRows";

// Publishing six hundred norms in batches, then reading their status, takes
// convex-test longer than bun's five seconds.
setDefaultTimeout(60_000);
// The tests that publish it are spread over the baseCatalog*.test.ts files,
// each under about ten seconds, so the test runner's workers share them.

// Each category's codes share a prefix, so a code says where its norm sits.
const prefixes = new Map(
  baseCategories.map((category) => [category.name, category.prefix]),
);

describe("the base catalog's data", () => {
  test("gives every norm a unique code in its category's series", () => {
    const codes = baseNorms.map((norm) => norm.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const norm of baseNorms) {
      expect(norm.code).toMatch(
        new RegExp(`^DV-${prefixes.get(norm.category)}-\\d{2}$`),
      );
    }
    expect(new Set(baseNorms.map((norm) => norm.category))).toEqual(
      new Set(baseCategories.map((category) => category.name)),
    );
  });

  // A withdrawn norm leaves a gap in its series (ADR 0012), so the numbers
  // only have to climb within each category's file.
  test("numbers each category's series in rising order, under 100", () => {
    for (const category of baseCategories) {
      const numbers = baseNorms
        .filter((norm) => norm.category === category.name)
        .map((norm) => Number(norm.code.slice(-2)));
      expect(numbers.length).toBeGreaterThan(0);
      expect(numbers.length).toBeLessThan(100);
      expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
      expect(new Set(numbers).size).toBe(numbers.length);
    }
    expect(baseNorms.length).toBeGreaterThanOrEqual(500);
  });

  // Convex deploys every file under convex/, and a module path may hold only
  // letters, digits, underscores and periods: a hyphen fails the deploy.
  test("names each category's file the way Convex accepts a module", () => {
    const files = readdirSync(join(import.meta.dir, "base"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(file).toMatch(/^[A-Za-z0-9_.]+$/);
    }
  });

  test("writes each norm the way the catalog stores it", () => {
    for (const norm of baseNorms) {
      for (const text of [norm.title, norm.includes, norm.measurement]) {
        expect(text.trim()).toBe(text);
        expect(text.length).toBeGreaterThan(0);
      }
      expect(norm.title.length).toBeLessThanOrEqual(500);
      expect(normalizeUnit(norm.unit)).toBe(norm.unit);
      expect(isKnownUnit(norm.unit)).toBe(true);
      expect(isPercentUnit(norm.unit)).toBe(false);
      expect(norm.resources.length).toBeGreaterThan(0);
      expect(() => validateResources(norm.resources)).not.toThrow();
    }
  });

  test("consumes known units in positive quantities, priced unless a percentage", () => {
    for (const norm of baseNorms) {
      const names = norm.resources.map((resource) => resource.name);
      expect(new Set(names).size).toBe(names.length);
      for (const resource of norm.resources) {
        expect(normalizeUnit(resource.unit)).toBe(resource.unit);
        expect(isKnownUnit(resource.unit)).toBe(true);
        expect(resource.quantity).toBeGreaterThan(0);
        if (isPercentUnit(resource.unit)) {
          expect(resource.referencePrice).toBeUndefined();
        } else {
          expect(resource.referencePrice).toBeGreaterThan(0);
        }
        if (resource.kind === "labor") {
          expect(resource.unit).toBe("ora");
        }
      }
    }
  });

  test("gives a resource the same unit and price in every norm", () => {
    const seen = new Map<string, string>();
    for (const norm of baseNorms) {
      for (const resource of norm.resources) {
        const key = `${resource.kind}:${resource.name}`;
        const value = `${resource.unit}:${resource.referencePrice}`;
        expect(`${key} ${seen.get(key) ?? value}`).toBe(`${key} ${value}`);
        seen.set(key, value);
      }
    }
  });

  // A resource two categories consume lives in base/resources.ts: two copies
  // drift apart, or end up under two names for one product (ADR 0039).
  test("defines each resource in one file", () => {
    const definedIn = new Map<string, string>();
    for (const file of readdirSync(join(import.meta.dir, "base"))) {
      const source = readFileSync(join(import.meta.dir, "base", file), "utf8");
      for (const [, , name] of source.matchAll(
        /\b(?:material|labor|equipment|transport)\(\s*(["'])(.+?)\1/g,
      )) {
        expect(`${name} ${definedIn.get(name) ?? file}`).toBe(
          `${name} ${file}`,
        );
        definedIn.set(name, file);
      }
    }
    expect(definedIn.size).toBeGreaterThan(500);
  });

  test("writes Romanian with comma-below diacritics", () => {
    const text = JSON.stringify(baseNorms);
    expect(text).not.toMatch(/[şţŞŢ]/);
  });
});

describe("publishing the base catalog", () => {
  test("publishes every norm as a verified base norm of this edition", async () => {
    const t = setup();
    const admin = await signIn(t, { name: "Admin", superadmin: true });
    const before = await admin.as.query(api.catalog.baseCatalog.status, {});
    expect(before.edition).toBe(BASE_EDITION);
    expect(before.norms.map((norm) => norm.state)).toEqual(
      baseNorms.map(() => "new"),
    );

    await publishBaseCatalog(t, admin);

    const after = await admin.as.query(api.catalog.baseCatalog.status, {});
    expect(after.norms.every((norm) => norm.state === "unchanged")).toBe(true);
    expect(after.norms.every((norm) => norm.version === 1)).toBe(true);
    const [masonry] = await normWithCode(t, "DV-ZID-03");
    if (!masonry) {
      throw new Error("DV-ZID-03 was not published");
    }
    expect(masonry).toMatchObject({
      source: "base",
      visibility: "public",
      status: "published",
      version: 1,
      lineageId: masonry._id,
      category: "Zidărie",
      unit: "mc",
      edition: BASE_EDITION,
      verifiedBy: admin.userId,
    });
    const norm = await admin.as.query(api.catalog.norms.get, {
      normId: masonry._id,
    });
    const expected = baseNorms.find((row) => row.code === "DV-ZID-03");
    expect(
      norm.resources.map((row) => [row.name, row.quantity, row.referencePrice]),
    ).toEqual(
      (expected?.resources ?? []).map((row) => [
        row.name,
        row.quantity,
        row.referencePrice,
      ]),
    );
  });

  test("is for super admins only", async () => {
    const t = setup();
    const ana = await firmOwner(t, "Ana");
    await expect(
      ana.as.query(api.catalog.baseCatalog.status, {}),
    ).rejects.toThrow(/forbidden/);
    await expect(
      ana.as.mutation(api.catalog.baseCatalog.publish, {}),
    ).rejects.toThrow(/forbidden/);
    const norms = await t.run(
      async (ctx) => await ctx.db.query("norms").collect(),
    );
    expect(norms).toHaveLength(0);
  });
});
