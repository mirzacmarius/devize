// What the agent searches for when it looks for new Producători: the base
// catalog's categories that have products with makers (not demolition or
// scaffolding), each with the products to look for, in the words Romanian
// makers and stores use. The key is the base category's.

export type DiscoveryCategory = { key: string; name: string; products: string };

export const discoveryCategories: readonly DiscoveryCategory[] = [
  {
    key: "trm",
    name: "Termoizolații",
    products:
      "vată minerală, polistiren expandat și extrudat, sisteme termoizolante pentru fațade (ETICS), adezivi și dibluri pentru termosisteme",
  },
  {
    key: "zid",
    name: "Zidărie",
    products:
      "blocuri ceramice, BCA, blocuri din beton, cărămidă, mortare de zidărie",
  },
  {
    key: "plc",
    name: "Placaje",
    products:
      "gresie, faianță, adezivi și chituri pentru plăci ceramice, profile de finisaj",
  },
  {
    key: "ten",
    name: "Tencuieli și gleturi",
    products:
      "tencuieli pe bază de ipsos și de ciment, tencuieli decorative, gleturi, amorse",
  },
  {
    key: "hdr",
    name: "Hidroizolații",
    products:
      "membrane bituminoase, hidroizolații lichide și cimentoase, membrane PVC și TPO, benzi de etanșare",
  },
  {
    key: "aco",
    name: "Acoperișuri",
    products:
      "țiglă ceramică și din beton, tablă tip țiglă, membrane de acoperiș, sisteme pluviale, ferestre de mansardă",
  },
  {
    key: "gip",
    name: "Gips-carton",
    products: "plăci de gips-carton, profile metalice, benzi și accesorii",
  },
  {
    key: "prd",
    name: "Pardoseli",
    products:
      "șape autonivelante, parchet, pardoseli din PVC și LVT, rășini pentru pardoseli",
  },
  {
    key: "zug",
    name: "Zugrăveli și vopsitorii",
    products:
      "vopsele lavabile interioare, vopsele de fațadă, grunduri, lacuri și vopsele pentru lemn și metal",
  },
  {
    key: "tam",
    name: "Tâmplărie",
    products:
      "ferestre și uși din PVC și aluminiu, profile de tâmplărie, uși de interior, feronerie",
  },
  {
    key: "bet",
    name: "Betoane și armături",
    products:
      "betoane gata preparate, mortare uscate, aditivi pentru beton, oțel beton, plase sudate",
  },
  {
    key: "san",
    name: "Instalații sanitare",
    products:
      "țevi și fitinguri din PP, PEX și PVC, obiecte sanitare, baterii, sisteme de canalizare",
  },
  {
    key: "inc",
    name: "Instalații termice",
    products:
      "centrale termice, calorifere, încălzire în pardoseală, pompe de căldură, țevi multistrat",
  },
  {
    key: "ven",
    name: "Ventilație și climatizare",
    products:
      "tubulatură de ventilație, recuperatoare de căldură, aparate de climatizare",
  },
  {
    key: "ele",
    name: "Instalații electrice",
    products:
      "cabluri electrice, tuburi și canale de protecție, aparataj, tablouri electrice, corpuri de iluminat",
  },
  {
    key: "csl",
    name: "Curenți slabi",
    products:
      "cablare structurată, detecție și semnalizare incendiu, supraveghere video, interfonie",
  },
  {
    key: "gaz",
    name: "Instalații de gaze",
    products: "țevi din polietilenă pentru gaze, robinete, detectoare de gaz",
  },
  {
    key: "ter",
    name: "Terasamente și lucrări exterioare",
    products: "pavele, borduri, geotextile, sisteme de drenaj, rigole",
  },
  {
    key: "rep",
    name: "Reparații și consolidări",
    products:
      "mortare de reparații pentru beton, ancore chimice, sisteme de consolidare cu fibră de carbon, injecții",
  },
  {
    key: "met",
    name: "Confecții metalice",
    products:
      "profile din oțel, structuri metalice ușoare, panouri sandwich, grătare metalice",
  },
];

export function discoveryCategory(key: string): DiscoveryCategory | undefined {
  return discoveryCategories.find((category) => category.key === key);
}

/**
 * The category the agent searches next: the first one never searched, else
 * the one searched longest ago.
 */
export function nextCategory(
  lastRunByCategory: ReadonlyMap<string, number>,
): DiscoveryCategory {
  let next = discoveryCategories[0] as DiscoveryCategory;
  let oldest = Number.POSITIVE_INFINITY;
  for (const category of discoveryCategories) {
    const last = lastRunByCategory.get(category.key);
    if (last === undefined) {
      return category;
    }
    if (last < oldest) {
      oldest = last;
      next = category;
    }
  }
  return next;
}
