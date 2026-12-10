import { describe, expect, test } from "bun:test";
import { urlKey } from "../../manufacturers/lib/text";
import { cleanDiscovery, siteDomain } from "./discovery";
import type { DiscoveryOutput } from "./schemas";

type Firm = DiscoveryOutput["firms"][number];

// Made-up firms: the discovery never sees a real producer's norms either.
function firm(fields: Partial<Firm> = {}): Firm {
  return {
    name: "Izotest",
    legalName: "Izotest Materiale SRL",
    website: "https://www.izotest.example/",
    kind: "producer",
    brands: ["IzoPlus"],
    categories: ["termoizolații"],
    mainProducts: ["vată minerală"],
    retailers: ["Dedeman", "brico depot", "Altul"],
    sizeBand: "large",
    sizeSourceUrl: "https://registru.example/izotest",
    hasDatasheets: true,
    reason: "Vată minerală vândută în toate magazinele mari.",
    sources: ["https://www.izotest.example/produse"],
    ...fields,
  };
}

const seen = {
  urls: new Set(
    [
      "https://www.izotest.example/produse",
      "https://registru.example/izotest",
      "https://altul.example/",
    ].map(urlKey),
  ),
  titles: new Map([[urlKey("https://www.izotest.example/produse"), "Produse"]]),
};
const none = { nameKeys: new Set<string>(), domains: new Set<string>() };

describe("cleanDiscovery", () => {
  test("keeps a firm a page showed, with its sources and stores", () => {
    const [found] = cleanDiscovery({ firms: [firm()] }, seen, none);
    expect(found).toMatchObject({
      name: "Izotest",
      website: "https://www.izotest.example/",
      retailers: ["Dedeman", "BRICO"],
      sizeBand: "large",
      sizeSourceUrl: "https://registru.example/izotest",
      sources: [
        { url: "https://www.izotest.example/produse", title: "Produse" },
      ],
    });
  });

  test("drops a firm no page showed, and a size no page gave", () => {
    expect(
      cleanDiscovery(
        { firms: [firm({ sources: ["https://nevazut.example/"] })] },
        seen,
        none,
      ),
    ).toEqual([]);
    const [found] = cleanDiscovery(
      { firms: [firm({ sizeSourceUrl: "https://nevazut.example/" })] },
      seen,
      none,
    );
    expect(found?.sizeBand).toBeUndefined();
  });

  test("skips firms Devize has, by name or domain, and repeats", () => {
    expect(
      cleanDiscovery({ firms: [firm()] }, seen, {
        nameKeys: new Set(["izotest"]),
        domains: new Set(),
      }),
    ).toEqual([]);
    expect(
      cleanDiscovery({ firms: [firm({ name: "Alt nume" })] }, seen, {
        nameKeys: new Set(),
        domains: new Set(["izotest.example"]),
      }),
    ).toEqual([]);
    expect(
      cleanDiscovery(
        { firms: [firm(), firm({ name: "Izotest SRL" })] },
        seen,
        none,
      ),
    ).toHaveLength(1);
  });
});

describe("siteDomain", () => {
  test("reads the domain without www, with or without a scheme", () => {
    expect(siteDomain("https://www.Izotest.example/ro")).toBe(
      "izotest.example",
    );
    expect(siteDomain("izotest.example")).toBe("izotest.example");
    expect(siteDomain("")).toBeUndefined();
    expect(siteDomain("localhost")).toBeUndefined();
  });
});
