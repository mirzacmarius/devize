import { describe, expect, test } from "bun:test";
import { brandKeys, holdsWords, searchKeys } from "./brands";

describe("brandKeys", () => {
  test("keeps the name and brands a firm is searched by", () => {
    expect(
      brandKeys({
        name: "Izotest România SRL",
        displayName: "Izotest",
        brands: ["IzoPlus Max", "Termo", "Ab"],
      }),
    ).toEqual(["izotest", "izoplus max"]);
  });
});

describe("holdsWords", () => {
  test("matches whole words only", () => {
    expect(holdsWords("adeziv izotest flex 25 kg", "izotest")).toBe(true);
    expect(holdsWords("adeziv izotestare", "izotest")).toBe(false);
    expect(holdsWords("placa izoplus max 10", "izoplus max")).toBe(true);
  });
});

describe("searchKeys", () => {
  test("gives words and pairs, without generic product words", () => {
    expect(searchKeys("Adeziv Izotest flex")).toEqual([
      "izotest",
      "flex",
      "adeziv izotest",
      "izotest flex",
    ]);
    expect(searchKeys("a b")).toEqual([]);
  });
});
