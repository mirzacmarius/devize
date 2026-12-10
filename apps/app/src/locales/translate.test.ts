import { describe, expect, test } from "bun:test";
import { createElement, isValidElement } from "react";
import { createT } from "./translate";

const table = {
  "estimates.count#zero": "Niciun deviz",
  "estimates.count#one": "Un deviz",
  "estimates.count#few": "{count} devize",
  "estimates.count#other": "{count} de devize",
  "estimates.rows#one": "Un rând",
  "estimates.rows#other": "{count} rânduri",
  "estimates.terms": "Acceptă {terms} și {dpa}.",
};

// The translate function replaced next-international's: these are the
// Romanian forms a wrong rule would get wrong ("20 devize", "0 devize").
describe("plural forms", () => {
  const t = createT("ro", table, "estimates");
  test("Romanian picks one, few and other as its grammar does", () => {
    expect(t("count", { count: 1 })).toBe("Un deviz");
    expect(t("count", { count: 3 })).toBe("3 devize");
    expect(t("count", { count: 19 })).toBe("19 devize");
    expect(t("count", { count: 20 })).toBe("20 de devize");
    expect(t("count", { count: 101 })).toBe("101 devize");
  });

  test("zero has its own text where the dictionary gives one", () => {
    expect(t("count", { count: 0 })).toBe("Niciun deviz");
    // Without #zero or #few, Romanian's form for 0 and 2 falls back to other.
    expect(t("rows", { count: 0 })).toBe("0 rânduri");
    expect(t("rows", { count: 2 })).toBe("2 rânduri");
  });
});

test("a link as a param makes a list of nodes, each with its own key", () => {
  const t = createT("ro", table, "estimates");
  const link = (label: string) => createElement("a", { href: "#" }, label);
  const nodes = t("terms", { terms: link("termenii"), dpa: link("acordul") });
  expect(Array.isArray(nodes)).toBe(true);
  const elements = (nodes as unknown[]).filter(isValidElement);
  expect(elements).toHaveLength(2);
  expect(new Set(elements.map((element) => element.key)).size).toBe(2);
  expect(
    (nodes as unknown[]).filter((node) => typeof node === "string").join(""),
  ).toBe("Acceptă  și .");
});
