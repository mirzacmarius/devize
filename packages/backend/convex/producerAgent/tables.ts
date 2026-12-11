import { defineTable } from "convex/server";
import { v } from "convex/values";
import {
  agentEventKind,
  demand,
  dossierStatus,
  firmKind,
  replyKind,
  sampleNorm,
  scorePart,
  sizeBand,
} from "./validators";

// The Agentul de producători (docs/adr/0058, 0062): it finds Producători,
// ranks them by how much contractors need their norms, prepares what the
// first email shows them, drafts the follow-ups and sorts their replies.
// People still approve every email.
export const producerAgentTables = {
  // How far the agent may go on its own, one row. Off until a super admin
  // turns it on; whoever saved it last is who its work is done for.
  agentSettings: defineTable({
    enabled: v.boolean(),
    // Lei are not used here: the Claude API bills in US dollars.
    monthlyBudgetUsd: v.number(),
    discoveriesPerWeek: v.number(),
    researchPerDay: v.number(),
    dossiersPerDay: v.number(),
    updatedBy: v.id("users"),
    updatedAt: v.number(),
  }),

  // One discovery run: the category it searched and what came of it.
  agentDiscoveryRuns: defineTable({
    aiJobId: v.id("aiJobs"),
    // A key of producerAgent/lib/categories.ts.
    category: v.string(),
    found: v.optional(v.number()),
    created: v.optional(v.number()),
    // None when the agent started it by itself.
    userId: v.optional(v.id("users")),
  })
    .index("by_aiJobId", ["aiJobId"])
    .index("by_category", ["category"]),

  // What the discovery knew about a Producător it added: why it fits, what
  // kind of firm it is, how big, and the pages that show it.
  agentDiscoveries: defineTable({
    manufacturerId: v.id("manufacturers"),
    runId: v.id("agentDiscoveryRuns"),
    category: v.string(),
    kind: firmKind,
    sizeBand: v.optional(sizeBand),
    sizeSourceUrl: v.optional(v.string()),
    hasDatasheets: v.boolean(),
    reason: v.string(),
    sources: v.array(
      v.object({ url: v.string(), title: v.optional(v.string()) }),
    ),
  }).index("by_manufacturerId", ["manufacturerId"]),

  // A Producător's priority, 0 to 100, with the reasons behind it. Worked
  // out again every day and after research.
  agentScores: defineTable({
    manufacturerId: v.id("manufacturers"),
    score: v.number(),
    parts: v.array(scorePart),
    // Why the agent leaves it alone: it declined, was excluded, or its
    // domain asked us to stop. Its score is then 0.
    blocked: v.optional(v.string()),
    demand: demand,
    computedAt: v.number(),
  })
    .index("by_manufacturerId", ["manufacturerId"])
    .index("by_score", ["score"]),

  // The words a Producător is searched by (its name and brands), lower case
  // and without diacritics, so a catalog search can be matched to it.
  agentBrands: defineTable({
    key: v.string(),
    manufacturerId: v.id("manufacturers"),
  })
    .index("by_key", ["key"])
    .index("by_manufacturerId", ["manufacturerId"]),

  // Catalog searches for a Producător that has no published norm yet, a
  // month (YYYY-MM, Romania's time) at a time.
  searchDemand: defineTable({
    manufacturerId: v.id("manufacturers"),
    month: v.string(),
    searches: v.number(),
    firms: v.number(),
  })
    .index("by_manufacturerId_and_month", ["manufacturerId", "month"])
    .index("by_month", ["month"]),

  // Which firms those searches came from, only to count each once. Never
  // shown; deleted with the firm, and after a year.
  searchDemandFirms: defineTable({
    manufacturerId: v.id("manufacturers"),
    month: v.string(),
    organizationId: v.id("organizations"),
  })
    .index("by_manufacturerId_and_month_and_organizationId", [
      "manufacturerId",
      "month",
      "organizationId",
    ])
    .index("by_organizationId", ["organizationId"])
    .index("by_month", ["month"]),

  // What the first email can show a Producător: how much contractors in
  // Devize reach for it, and a sample norm written from its public data
  // sheet. One per Producător, made again on request.
  agentDossiers: defineTable({
    manufacturerId: v.id("manufacturers"),
    status: dossierStatus,
    aiJobId: v.optional(v.id("aiJobs")),
    datasheet: v.optional(v.object({ title: v.string(), url: v.string() })),
    norm: v.optional(sampleNorm),
    // The draft the Producător started from the sample, once it claimed its
    // profile (ADR 0058).
    normId: v.optional(v.id("norms")),
    demand: demand,
    error: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_manufacturerId", ["manufacturerId"])
    .index("by_aiJobId", ["aiJobId"]),

  // The journal: everything the agent did, and what people did with it.
  // Company names only, never a person's address.
  agentEvents: defineTable({
    kind: agentEventKind,
    manufacturerId: v.optional(v.id("manufacturers")),
    // The firm's name when it happened, for after it is gone.
    firm: v.optional(v.string()),
    // None when the agent did it by itself.
    userId: v.optional(v.id("users")),
    aiJobId: v.optional(v.id("aiJobs")),
    detail: v.optional(v.string()),
    undoneAt: v.optional(v.number()),
    undoneBy: v.optional(v.id("users")),
  })
    .index("by_manufacturerId", ["manufacturerId"])
    .index("by_kind", ["kind"])
    .index("by_aiJobId", ["aiJobId"]),

  // Firms a super admin turned down, by name and domain, so no discovery
  // adds them again. Company facts only; kept for good.
  agentRejections: defineTable({
    nameKey: v.string(),
    domain: v.optional(v.string()),
    rejectedBy: v.id("users"),
  })
    .index("by_nameKey", ["nameKey"])
    .index("by_domain", ["domain"]),

  // A firm's reply to our emails as Claude sorted it (ADR 0062). The reply's
  // text and who wrote it are not kept: only its kind, a summary without
  // names or addresses, and the answer drafted, which is an email like any
  // other and goes by the same retention.
  producerReplies: defineTable({
    manufacturerId: v.id("manufacturers"),
    kind: replyKind,
    summary: v.string(),
    // For "later": the day they asked us to come back, as a timestamp.
    comeBackAt: v.optional(v.number()),
    // Money, contracts or legal terms came up: Marius answers himself.
    needsOwner: v.boolean(),
    answerId: v.optional(v.id("outreachMessages")),
    aiJobId: v.id("aiJobs"),
    loggedBy: v.id("users"),
  }).index("by_manufacturerId", ["manufacturerId"]),

  // A page that presents Devize to one Producător that showed interest
  // (ADR 0058): its own counts and the sample norm, at a private link the
  // answer to its reply carries. Company facts only. Counts how often it was
  // opened, so the relationship shows whether the firm looked.
  producerPresentations: defineTable({
    manufacturerId: v.id("manufacturers"),
    token: v.string(),
    expiresAt: v.number(),
    createdBy: v.id("users"),
    views: v.number(),
    firstViewedAt: v.optional(v.number()),
    lastViewedAt: v.optional(v.number()),
  })
    .index("by_token", ["token"])
    .index("by_manufacturerId", ["manufacturerId"]),
};
