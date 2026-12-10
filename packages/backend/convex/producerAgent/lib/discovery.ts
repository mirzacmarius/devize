import type { Infer } from "convex/values";
import { nameKey, urlKey } from "../../manufacturers/lib/text";
import type { discoveredFirm } from "../validators";
import type { DiscoveryOutput } from "./schemas";

export type DiscoveredFirm = Infer<typeof discoveredFirm>;

const MAX_FIRMS = 15;
const MAX_SOURCES = 10;

const retailerNames: Record<string, string> = {
  dedeman: "Dedeman",
  "leroy merlin": "Leroy Merlin",
  hornbach: "Hornbach",
  brico: "BRICO",
  "brico depot": "BRICO",
  "brico dépôt": "BRICO",
};

/** A site's domain without "www.", lower case: "firma.ro". */
export function siteDomain(url: string | null | undefined): string | undefined {
  if (!url?.trim()) {
    return undefined;
  }
  try {
    const parsed = new URL(
      url.includes("://") ? url.trim() : `https://${url.trim()}`,
    );
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    return host.includes(".") ? host : undefined;
  } catch {
    return undefined;
  }
}

function text(value: string | null | undefined, max: number) {
  const result = value?.replace(/\s+/g, " ").trim();
  return result ? result.slice(0, max) : undefined;
}

function list(values: readonly string[], max: number, length = 120) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const cleaned = text(value, length);
    if (cleaned && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      result.push(cleaned);
    }
  }
  return result.slice(0, max);
}

/**
 * The firms a discovery found, kept only when a page the search saw shows
 * them, and not when Devize already has them, a super admin turned them
 * down, or their domain asked us to stop. Facts whose page the search never
 * saw are dropped, like research drops them.
 */
export function cleanDiscovery(
  output: DiscoveryOutput,
  seen: { urls: ReadonlySet<string>; titles: ReadonlyMap<string, string> },
  known: { nameKeys: ReadonlySet<string>; domains: ReadonlySet<string> },
): DiscoveredFirm[] {
  const firms: DiscoveredFirm[] = [];
  const nameKeys = new Set(known.nameKeys);
  const domains = new Set(known.domains);
  for (const firm of output.firms) {
    const name = text(firm.name, 120);
    const key = name ? nameKey(name) : "";
    if (!name || !key || nameKeys.has(key)) {
      continue;
    }
    const sources = list(firm.sources, MAX_SOURCES, 2000)
      .filter((url) => seen.urls.has(urlKey(url)))
      .map((url) => {
        const title = seen.titles.get(urlKey(url));
        return title ? { url, title } : { url };
      });
    if (sources.length === 0) {
      continue;
    }
    const domain = siteDomain(firm.website);
    if (domain && domains.has(domain)) {
      continue;
    }
    const sizeSourceUrl =
      firm.sizeSourceUrl && seen.urls.has(urlKey(firm.sizeSourceUrl))
        ? firm.sizeSourceUrl
        : undefined;
    nameKeys.add(key);
    if (domain) {
      domains.add(domain);
    }
    firms.push({
      name,
      legalName: text(firm.legalName, 200),
      website: domain ? text(firm.website, 300) : undefined,
      kind: firm.kind,
      brands: list(firm.brands, 10),
      categories: list(firm.categories, 8),
      mainProducts: list(firm.mainProducts, 5),
      retailers: [
        ...new Set(
          firm.retailers.flatMap(
            (retailer) => retailerNames[retailer.trim().toLowerCase()] ?? [],
          ),
        ),
      ],
      // A size counts only with the page it was read on.
      sizeBand: sizeSourceUrl ? (firm.sizeBand ?? undefined) : undefined,
      sizeSourceUrl: firm.sizeBand ? sizeSourceUrl : undefined,
      hasDatasheets: firm.hasDatasheets,
      reason: text(firm.reason, 300) ?? "",
      sources,
    });
    if (firms.length >= MAX_FIRMS) {
      break;
    }
  }
  return firms;
}
