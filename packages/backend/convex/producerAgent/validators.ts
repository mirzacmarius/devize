import { v } from "convex/values";
import { resourceKind } from "../manufacturers/validators";
import { datasheetCondition } from "../producers/validators";

// What the Agentul de producători did or a person did with its work, as the
// journal lists it. Each kind says whether and how it can be undone, in
// events.ts.
export const agentEventKind = v.union(
  // A discovery run started on one category.
  v.literal("discovery_started"),
  // A firm the discovery found and added as a Producător to research.
  v.literal("manufacturer_found"),
  v.literal("research_started"),
  v.literal("dossier_started"),
  // The month's AI budget ran out, so the agent paused until next month.
  v.literal("budget_reached"),
  // A super admin turned a found firm down; the agent never proposes it again.
  v.literal("candidate_rejected"),
  // A follow-up to the first email, drafted 7 or 21 days after it went.
  v.literal("followup_drafted"),
  // A firm's reply, pasted by a super admin and sorted by Claude.
  v.literal("reply_logged"),
  // The Producător, after claiming its profile, started a draft from the
  // sample norm in its dossier.
  v.literal("sample_used"),
  // The Producător opened the page presenting Devize to it, the first time.
  v.literal("presentation_viewed"),
);

// What a firm's reply says, as Claude sorts it (ADR 0062).
export const replyKind = v.union(
  // They want to take part or send norms.
  v.literal("interested"),
  // They ask something before deciding.
  v.literal("question"),
  // Not now: write again later, on a date when they gave one.
  v.literal("later"),
  // They don't want to.
  v.literal("declined"),
  // They asked us to stop writing.
  v.literal("stop"),
  // They sent their norms or say they will.
  v.literal("norms_sent"),
  // Someone else handles it, whom they may name.
  v.literal("wrong_person"),
  // An automatic answer: out of office, a ticket number.
  v.literal("auto_reply"),
  v.literal("other"),
);

// What a found firm is to its products: their maker, the one who brings them
// into Romania for a foreign maker, or only one who sells them.
export const firmKind = v.union(
  v.literal("producer"),
  v.literal("importer"),
  v.literal("distributor"),
);

// How big a found firm is, from a public source such as its yearly turnover.
export const sizeBand = v.union(
  v.literal("large"),
  v.literal("medium"),
  v.literal("small"),
);

// One reason a Producător's priority is what it is; the interface translates
// `code` and shows `detail` (a count, a store, a band).
export const scorePart = v.object({
  code: v.string(),
  points: v.number(),
  detail: v.optional(v.string()),
});

// How much contractors in Devize already reach for a Producător: the firms
// that named one of its brands in a resource of their own, and the firms
// that searched the catalog for it and found no norm of its.
export const demand = v.object({
  resourceFirms: v.number(),
  searchFirms: v.number(),
  searches: v.number(),
});

export const dossierStatus = v.union(
  v.literal("reading"),
  v.literal("ready"),
  v.literal("failed"),
  // Research found no public data sheet to write the sample norm from.
  v.literal("no_datasheet"),
);

// The sample Normă de producător the agent writes from a public data sheet,
// to show the firm what its norms look like in Devize. It never reaches the
// catalog: the firm confirms it, or not, after it claims its profile.
export const sampleNorm = v.object({
  product: v.object({ name: v.string(), packaging: v.optional(v.string()) }),
  norm: v.object({
    code: v.string(),
    title: v.string(),
    unit: v.string(),
    category: v.optional(v.string()),
    includes: v.optional(v.string()),
    excludes: v.optional(v.string()),
    measurement: v.optional(v.string()),
  }),
  resources: v.array(
    v.object({
      kind: resourceKind,
      name: v.string(),
      unit: v.string(),
      quantity: v.number(),
      note: v.optional(v.string()),
    }),
  ),
  sourcePages: v.array(v.number()),
  conditions: v.array(datasheetCondition),
  checks: v.array(v.string()),
});

// What the discovery returns for one firm, after the action checked its
// sources against the pages the search saw.
export const discoveredFirm = v.object({
  name: v.string(),
  legalName: v.optional(v.string()),
  website: v.optional(v.string()),
  kind: firmKind,
  brands: v.array(v.string()),
  categories: v.array(v.string()),
  mainProducts: v.array(v.string()),
  retailers: v.array(v.string()),
  sizeBand: v.optional(sizeBand),
  sizeSourceUrl: v.optional(v.string()),
  hasDatasheets: v.boolean(),
  reason: v.string(),
  sources: v.array(
    v.object({ url: v.string(), title: v.optional(v.string()) }),
  ),
});
