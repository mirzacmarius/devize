// A Producător's priority for the agent, 0 to 100, and the reasons behind
// it. Contractors' own demand weighs most, then how ready the firm is to give
// us norms, then its size and how we can reach it.

export type ScorePart = { code: string; points: number; detail?: string };

export type ScoreInput = {
  status: string;
  normsStatus: string;
  claimStatus: string;
  researched: boolean;
  existingNorms: number;
  technicalDocs: number;
  declaredConsumption: number;
  retailers: number;
  // From the discovery, when the agent found the firm.
  kind?: "producer" | "importer" | "distributor";
  sizeBand?: "large" | "medium" | "small";
  hasDatasheets?: boolean;
  // Verified addresses on its own site: office@ or a department's.
  companyContacts: number;
  forms: number;
  // Its domain or every address it has asked us to stop.
  suppressed: boolean;
  publishedNorms: boolean;
  demand: { resourceFirms: number; searchFirms: number };
};

export type Score = { score: number; parts: ScorePart[]; blocked?: string };

function capped(points: number, cap: number) {
  return Math.min(points, cap);
}

export function priorityOf(input: ScoreInput): Score {
  if (input.status === "excluded" || input.status === "declined") {
    return { score: 0, parts: [], blocked: input.status };
  }
  if (input.suppressed) {
    return { score: 0, parts: [], blocked: "suppressed" };
  }
  const parts: ScorePart[] = [];
  const add = (code: string, points: number, detail?: string | number) => {
    if (points !== 0) {
      parts.push({
        code,
        points,
        ...(detail === undefined ? {} : { detail: String(detail) }),
      });
    }
  };

  // Demand, up to 45: firms that named its brands in their own resources,
  // and firms that searched for it and found no norm of its.
  const { resourceFirms, searchFirms } = input.demand;
  add("resource_firms", capped(resourceFirms * 5, 25), resourceFirms);
  add("search_firms", capped(searchFirms * 4, 20), searchFirms);

  // Readiness, up to 30: norms it already has are the quickest to get, and
  // public data sheets let us write it a sample norm.
  if (input.existingNorms > 0 || input.normsStatus === "existing") {
    add("existing_norms", 15, input.existingNorms || undefined);
  }
  const datasheets =
    input.technicalDocs > 0 || input.hasDatasheets === true ? 8 : 0;
  add("datasheets", datasheets, input.technicalDocs || undefined);
  add(
    "declared_consumption",
    input.declaredConsumption > 0 ? 3 : 0,
    input.declaredConsumption || undefined,
  );
  add("retailers", capped(input.retailers * 2, 4), input.retailers);

  // Size and kind, up to 15. A distributor rarely writes norms itself.
  const size = input.sizeBand
    ? { large: 15, medium: 10, small: 4 }[input.sizeBand]
    : 6;
  add(`size_${input.sizeBand ?? "unknown"}`, size);
  if (input.kind === "importer") {
    add("kind_importer", -3);
  } else if (input.kind === "distributor") {
    add("kind_distributor", -8);
  }

  // Reach, up to 10. Before research we don't know its addresses yet.
  if (!input.researched) {
    add("not_researched", 5);
  } else if (input.companyContacts > 0) {
    add("company_contact", 10, input.companyContacts);
  } else if (input.forms > 0) {
    add("contact_form", 4);
  } else {
    add("no_contact", -10);
  }

  // A firm whose norms are already published needs no first email.
  if (input.publishedNorms) {
    add("published_norms", -20);
  }
  if (input.claimStatus === "claimed") {
    add("claimed", -20);
  }

  const total = parts.reduce((sum, part) => sum + part.points, 0);
  return { score: Math.max(0, Math.min(100, Math.round(total))), parts };
}
