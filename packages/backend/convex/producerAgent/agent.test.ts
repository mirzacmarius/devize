import { afterEach, describe, expect, test } from "bun:test";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { emptyUsage } from "../ai/pricing";
import {
  insertManufacturer,
  insertNormImport,
} from "../manufacturers/test.helper";
import { firmOwner, setup, signIn, type TestConvex } from "../test.helper";
import type { DiscoveredFirm } from "./lib/discovery";

// Made-up producers only: real producers' norms and data sheets are
// copyrighted and the repository is public.

function found(fields: Partial<DiscoveredFirm> = {}): DiscoveredFirm {
  return {
    name: "Izotest",
    website: "https://www.izotest.example",
    kind: "producer",
    brands: ["IzoPlus"],
    categories: ["termoizolații"],
    mainProducts: ["vată minerală"],
    retailers: ["Dedeman"],
    sizeBand: "medium",
    hasDatasheets: true,
    reason: "Vată minerală vândută în magazinele mari.",
    sources: [{ url: "https://www.izotest.example/produse" }],
    ...fields,
  };
}

async function admin(t: TestConvex) {
  return await signIn(t, { name: "Admin", superadmin: true });
}

/** A discovery that started and is running, as its action sees it. */
async function runningDiscovery(
  t: TestConvex,
  as: Awaited<ReturnType<typeof admin>>["as"],
) {
  const jobId = await as.mutation(api.producerAgent.discovery.start, {
    category: "trm",
  });
  const state = await t.mutation(internal.producerAgent.discovery.begin, {
    jobId,
  });
  return { jobId, state };
}

describe("settings", () => {
  test("only super admins see and change them; the agent starts off", async () => {
    const t = setup();
    const boss = await admin(t);
    const other = await signIn(t, { name: "Altcineva" });
    const now = Date.now();
    await expect(
      other.as.query(api.producerAgent.settings.get, { now }),
    ).rejects.toThrow(/forbidden/);

    const before = await boss.as.query(api.producerAgent.settings.get, { now });
    expect(before.settings.enabled).toBe(false);
    expect(before.saved).toBe(false);

    await boss.as.mutation(api.producerAgent.settings.update, {
      enabled: true,
      researchPerDay: 5,
    });
    const after = await boss.as.query(api.producerAgent.settings.get, { now });
    expect(after.settings).toMatchObject({ enabled: true, researchPerDay: 5 });
    await expect(
      boss.as.mutation(api.producerAgent.settings.update, {
        researchPerDay: 2.5,
      }),
    ).rejects.toThrow(/invalid/);
    await expect(
      boss.as.mutation(api.producerAgent.settings.update, {
        monthlyBudgetUsd: -1,
      }),
    ).rejects.toThrow(/invalid/);
  });
});

describe("discovery", () => {
  test("adds the firms Devize doesn't have, with what it knew and a journal line", async () => {
    const t = setup();
    const boss = await admin(t);
    await insertManufacturer(t, boss.userId, {
      name: "Vechi Test",
      nameKey: "vechi test",
      website: "https://vechi.example",
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("suppressionList", {
        value: "@stop.example",
        addedBy: boss.userId,
      });
    });
    const { jobId, state } = await runningDiscovery(t, boss.as);
    expect(state?.category).toBe("trm");
    expect(state?.known).toContain("Vechi Test");
    await expect(
      boss.as.mutation(api.producerAgent.discovery.start, { category: "zid" }),
    ).rejects.toThrow(/already_running/);

    await t.mutation(internal.producerAgent.discovery.save, {
      jobId,
      usage: emptyUsage,
      firms: [
        found(),
        found({ name: "Vechi Test", website: undefined }),
        found({ name: "Alt Nume", website: "https://vechi.example/ro" }),
        found({ name: "Stop Test", website: "https://www.stop.example" }),
      ],
    });

    await t.run(async (ctx) => {
      const added = await ctx.db
        .query("manufacturers")
        .withIndex("by_nameKey", (q) => q.eq("nameKey", "izotest"))
        .unique();
      expect(added).toMatchObject({
        wave: 0,
        status: "new",
        brands: ["IzoPlus"],
        hints: "Vată minerală vândută în magazinele mari.",
      });
      expect(await ctx.db.query("manufacturers").collect()).toHaveLength(2);
      const discovery = await ctx.db.query("agentDiscoveries").unique();
      expect(discovery).toMatchObject({
        manufacturerId: added?._id,
        category: "trm",
        kind: "producer",
        sizeBand: "medium",
      });
      const run = await ctx.db.query("agentDiscoveryRuns").unique();
      expect(run).toMatchObject({ found: 4, created: 1 });
      expect((await ctx.db.get("aiJobs", jobId))?.status).toBe("succeeded");
      const kinds = (await ctx.db.query("agentEvents").collect()).map(
        (event) => event.kind,
      );
      expect(kinds).toEqual(["discovery_started", "manufacturer_found"]);
    });
  });

  test("a cancelled discovery saves nothing", async () => {
    const t = setup();
    const boss = await admin(t);
    const { jobId } = await runningDiscovery(t, boss.as);
    const [started] = await boss.as.query(api.producerAgent.events.journal, {});
    await boss.as.mutation(api.producerAgent.events.undo, {
      eventId: started?._id as Id<"agentEvents">,
    });
    await t.mutation(internal.producerAgent.discovery.save, {
      jobId,
      usage: { ...emptyUsage, inputTokens: 1000 },
      firms: [found()],
    });
    await t.run(async (ctx) => {
      expect(await ctx.db.query("manufacturers").collect()).toEqual([]);
      const job = await ctx.db.get("aiJobs", jobId);
      expect(job).toMatchObject({ status: "failed", error: "cancelled" });
      expect(job?.usage?.inputTokens).toBe(1000);
    });
  });

  test("a firm turned down goes, and no discovery adds it again", async () => {
    const t = setup();
    const boss = await admin(t);
    const first = await runningDiscovery(t, boss.as);
    await t.mutation(internal.producerAgent.discovery.save, {
      jobId: first.jobId,
      usage: emptyUsage,
      firms: [found()],
    });
    const [line] = await boss.as.query(api.producerAgent.events.journal, {});
    expect(line).toMatchObject({ kind: "manufacturer_found", canUndo: true });
    await boss.as.mutation(api.producerAgent.events.undo, {
      eventId: line?._id as Id<"agentEvents">,
    });

    const second = await runningDiscovery(t, boss.as);
    await t.mutation(internal.producerAgent.discovery.save, {
      jobId: second.jobId,
      usage: emptyUsage,
      firms: [found({ name: "Izotest Romania", website: "izotest.example" })],
    });
    await t.run(async (ctx) => {
      expect(await ctx.db.query("manufacturers").collect()).toEqual([]);
      expect(await ctx.db.query("agentDiscoveries").collect()).toEqual([]);
      expect(await ctx.db.query("agentRejections").collect()).toMatchObject([
        { nameKey: "izotest", domain: "izotest.example" },
      ]);
    });
    const journal = await boss.as.query(api.producerAgent.events.journal, {});
    expect(journal.map((event) => event.kind)).toContain("candidate_rejected");
    expect(
      journal.find((event) => event.kind === "manufacturer_found")?.undoneAt,
    ).toBeDefined();
  });

  test("a firm already written to can't be turned down", async () => {
    const t = setup();
    const boss = await admin(t);
    const { jobId } = await runningDiscovery(t, boss.as);
    await t.mutation(internal.producerAgent.discovery.save, {
      jobId,
      usage: emptyUsage,
      firms: [found()],
    });
    const manufacturerId = await t.run(async (ctx) => {
      const manufacturer = await ctx.db.query("manufacturers").unique();
      if (!manufacturer) {
        throw new Error("missing");
      }
      await ctx.db.insert("outreachMessages", {
        manufacturerId: manufacturer._id,
        step: "initial",
        variant: "B",
        status: "sent",
        to: "office@izotest.example",
        subject: "Normele de deviz Izotest în Devize",
        body: "…",
        vars: { firm: "Izotest" },
        issues: [],
        edited: false,
        updatedAt: Date.now(),
        sentAt: Date.now(),
      });
      return manufacturer._id;
    });
    await expect(
      boss.as.mutation(api.producerAgent.discovery.reject, { manufacturerId }),
    ).rejects.toThrow(/in_touch/);
  });
});

describe("demand and priority", () => {
  test("a firm's own resources and searches raise a producer without norms", async () => {
    const t = setup();
    const boss = await admin(t);
    const manufacturerId = await insertManufacturer(t, boss.userId, {
      name: "Izotest",
      nameKey: "izotest",
      status: "new",
      normsStatus: "unknown",
      brands: ["IzoPlus"],
    });
    const quiet = await insertManufacturer(t, boss.userId, {
      name: "Liniște Test",
      nameKey: "liniste test",
      status: "new",
      normsStatus: "unknown",
    });
    await t.mutation(internal.producerAgent.priority.recomputeOne, {
      manufacturerId,
    });

    const firm = await firmOwner(t, "Ana");
    const other = await firmOwner(t, "Bogdan");
    await t.run(async (ctx) => {
      await ctx.db.insert("resources", {
        kind: "material",
        name: "Vată IzoPlus 10 cm",
        nameKey: "vata izoplus 10 cm",
        unit: "mp",
        visibility: "private",
        organizationId: firm.organizationId,
      });
    });
    for (const as of [firm, firm, other]) {
      await as.as.mutation(api.producerAgent.demand.noteSearch, {
        organizationId: as.organizationId,
        text: "vata izotest",
      });
    }
    const stranger = await signIn(t, { name: "Străin" });
    await expect(
      stranger.as.mutation(api.producerAgent.demand.noteSearch, {
        organizationId: firm.organizationId,
        text: "izotest",
      }),
    ).rejects.toThrow();

    await t.mutation(internal.producerAgent.priority.sweep, {});
    const ranked = await boss.as.query(api.producerAgent.priority.ranked, {});
    expect(ranked.map((row) => row.manufacturerId)).toEqual([
      manufacturerId,
      quiet,
    ]);
    expect(ranked[0]?.demand).toEqual({
      resourceFirms: 1,
      searchFirms: 2,
      searches: 3,
    });

    // Deleting a firm deletes which producers it searched for.
    await t.run(async (ctx) => {
      const { deleteFirmSearchDemand } = await import("./demand");
      expect(await deleteFirmSearchDemand(ctx, firm.organizationId, 100)).toBe(
        1,
      );
    });
  });

  test("searches for a producer whose norms are published don't count", async () => {
    const t = setup();
    const boss = await admin(t);
    const manufacturerId = await insertManufacturer(t, boss.userId, {
      name: "Izotest",
      nameKey: "izotest",
    });
    const normImportId = await insertNormImport(
      t,
      boss.userId,
      manufacturerId,
      {
        consent: {
          note: "Acordul din emailul biroului tehnic",
          recordedBy: boss.userId,
          recordedAt: Date.now(),
        },
      },
    );
    await boss.as.mutation(api.catalog.publishing.publishImportedNorms, {
      normImportId,
    });
    await t.mutation(internal.producerAgent.priority.recomputeOne, {
      manufacturerId,
    });
    const firm = await firmOwner(t, "Ana");
    await firm.as.mutation(api.producerAgent.demand.noteSearch, {
      organizationId: firm.organizationId,
      text: "izotest",
    });
    await t.run(async (ctx) => {
      expect(await ctx.db.query("searchDemand").collect()).toEqual([]);
    });
  });

  test("a producer that declined is left alone", async () => {
    const t = setup();
    const boss = await admin(t);
    const manufacturerId = await insertManufacturer(t, boss.userId, {
      status: "declined",
    });
    await t.mutation(internal.producerAgent.priority.recomputeOne, {
      manufacturerId,
    });
    const [row] = await boss.as.query(api.producerAgent.priority.ranked, {});
    expect(row).toMatchObject({ score: 0, blocked: "declined" });
  });
});

describe("dossiers", () => {
  test("without a PDF data sheet the dossier holds only the demand", async () => {
    const t = setup();
    const boss = await admin(t);
    const manufacturerId = await insertManufacturer(t, boss.userId, {
      technicalDocs: [
        { title: "Pagina produsului", url: "https://izotest.example/vata" },
      ],
    });
    await boss.as.mutation(api.producerAgent.dossiers.prepare, {
      manufacturerId,
    });
    const dossier = await boss.as.query(api.producerAgent.dossiers.get, {
      manufacturerId,
    });
    expect(dossier).toMatchObject({ status: "no_datasheet", job: null });
  });

  test("writes the sample norm from the data sheet, and can be undone", async () => {
    const t = setup();
    const boss = await admin(t);
    const manufacturerId = await insertManufacturer(t, boss.userId, {
      technicalDocs: [
        {
          title: "Fișa tehnică IzoPlus",
          url: "https://izotest.example/ft.PDF",
        },
      ],
    });
    await boss.as.mutation(api.producerAgent.dossiers.prepare, {
      manufacturerId,
    });
    const reading = await boss.as.query(api.producerAgent.dossiers.get, {
      manufacturerId,
    });
    expect(reading).toMatchObject({
      status: "reading",
      datasheet: { url: "https://izotest.example/ft.PDF" },
    });
    const jobId = reading?.aiJobId as Id<"aiJobs">;
    const state = await t.mutation(internal.producerAgent.dossiers.begin, {
      jobId,
    });
    expect(state?.datasheet.title).toBe("Fișa tehnică IzoPlus");
    await t.mutation(internal.producerAgent.dossiers.save, {
      jobId,
      usage: emptyUsage,
      norm: {
        product: { name: "IzoPlus 100" },
        norm: {
          code: "IZP-01",
          title: "Termoizolare cu IzoPlus 100",
          unit: "mp",
        },
        resources: [
          {
            kind: "material",
            name: "IzoPlus 100",
            unit: "mp",
            quantity: 1.05,
            note: "Fișa tehnică, p. 2",
          },
        ],
        sourcePages: [2],
        conditions: [],
        checks: ["Verificați pierderile la tăiere."],
      },
    });
    const ready = await boss.as.query(api.producerAgent.dossiers.get, {
      manufacturerId,
    });
    expect(ready).toMatchObject({
      status: "ready",
      norm: { norm: { code: "IZP-01" } },
      job: { status: "succeeded" },
    });

    const journal = await boss.as.query(api.producerAgent.events.journal, {
      manufacturerId,
    });
    const line = journal.find((event) => event.kind === "dossier_started");
    await boss.as.mutation(api.producerAgent.events.undo, {
      eventId: line?._id as Id<"agentEvents">,
    });
    expect(
      await boss.as.query(api.producerAgent.dossiers.get, { manufacturerId }),
    ).toBeNull();
    await expect(
      boss.as.mutation(api.producerAgent.events.undo, {
        eventId: line?._id as Id<"agentEvents">,
      }),
    ).rejects.toThrow(/not_undoable/);
  });
});

describe("the hourly run", () => {
  // The run needs a Claude key to start work; other tests expect none.
  const key = process.env.ANTHROPIC_API_KEY;
  afterEach(() => {
    if (key === undefined) {
      delete process.env.ANTHROPIC_API_KEY;
    } else {
      process.env.ANTHROPIC_API_KEY = key;
    }
  });

  test("does nothing while the agent is off", async () => {
    const t = setup();
    const boss = await admin(t);
    await insertManufacturer(t, boss.userId, { status: "new" });
    process.env.ANTHROPIC_API_KEY = "test-key";
    await t.mutation(internal.producerAgent.loop.tick, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.query("aiJobs").collect()).toEqual([]);
    });
  });

  test("discovers, researches the best-ranked firms and prepares dossiers, within its allowances", async () => {
    const t = setup();
    const boss = await admin(t);
    process.env.ANTHROPIC_API_KEY = "test-key";
    // The run schedules Claude jobs, which this test only counts. Claude
    // turns the key down at once: against the offline fetch the client
    // retried for 7 s, past the 5 s a test has, whenever the jobs started
    // before afterEach took the key away (docs/test-failures.md).
    globalThis.fetch = (async () =>
      Response.json(
        {
          type: "error",
          error: { type: "authentication_error", message: "invalid key" },
        },
        { status: 401 },
      )) as unknown as typeof fetch;
    const best = await insertManufacturer(t, boss.userId, {
      name: "Izotest",
      nameKey: "izotest",
      status: "new",
      normsStatus: "existing",
      existingNorms: [
        {
          title: "Norme 2019",
          url: "https://izotest.example/n.pdf",
          kind: "public_pdf",
        },
      ],
    });
    const second = await insertManufacturer(t, boss.userId, {
      name: "Doi Test",
      nameKey: "doi test",
      status: "new",
      normsStatus: "unknown",
    });
    const researched = await insertManufacturer(t, boss.userId, {
      name: "Gata Test",
      nameKey: "gata test",
      status: "review",
      normsStatus: "none_found",
      researchedAt: Date.now(),
      technicalDocs: [{ title: "Fișă", url: "https://gata.example/fisa.pdf" }],
    });
    await t.mutation(internal.producerAgent.priority.sweep, {});
    await boss.as.mutation(api.producerAgent.settings.update, {
      enabled: true,
      researchPerDay: 1,
      dossiersPerDay: 1,
      discoveriesPerWeek: 1,
    });

    await t.mutation(internal.producerAgent.loop.tick, {});
    await t.mutation(internal.producerAgent.loop.tick, {});

    await t.run(async (ctx) => {
      const jobs = await ctx.db.query("aiJobs").collect();
      expect(
        jobs.map((job) => `${job.kind}:${job.manufacturerId ?? ""}`).sort(),
      ).toEqual(
        [
          `manufacturer_research:${best}`,
          "producer_discovery:",
          `producer_sample_norm:${researched}`,
        ].sort(),
      );
      expect(jobs.every((job) => job.createdBy === boss.userId)).toBe(true);
      const run = await ctx.db.query("agentDiscoveryRuns").unique();
      expect(run?.category).toBe("trm");
      expect(run?.userId).toBeUndefined();
    });
    const journal = await boss.as.query(api.producerAgent.events.journal, {});
    expect(journal.every((event) => event.byAgent)).toBe(true);
    expect(journal.map((event) => event.manufacturerId)).not.toContain(second);
    // The jobs end here, with the key and the fake fetch still in place.
    await t.finishAllScheduledFunctions(() => {});
  });

  test("stops at the month's budget and says so once", async () => {
    const t = setup();
    const boss = await admin(t);
    process.env.ANTHROPIC_API_KEY = "test-key";
    await insertManufacturer(t, boss.userId, { status: "new" });
    await t.mutation(internal.producerAgent.priority.sweep, {});
    await boss.as.mutation(api.producerAgent.settings.update, {
      enabled: true,
      monthlyBudgetUsd: 5,
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("aiJobs", {
        kind: "manufacturer_research",
        status: "succeeded",
        costUsd: 5.2,
      });
    });
    await t.mutation(internal.producerAgent.loop.tick, {});
    await t.mutation(internal.producerAgent.loop.tick, {});
    await t.run(async (ctx) => {
      expect(await ctx.db.query("aiJobs").collect()).toHaveLength(1);
      const events = await ctx.db.query("agentEvents").collect();
      expect(events.map((event) => event.kind)).toEqual(["budget_reached"]);
    });
    const { spentUsd } = await boss.as.query(api.producerAgent.settings.get, {
      now: Date.now(),
    });
    expect(spentUsd).toBeCloseTo(5.2);
  });

  test("undoing research stops it and rejects its draft", async () => {
    const t = setup();
    const boss = await admin(t);
    process.env.ANTHROPIC_API_KEY = "test-key";
    const manufacturerId = await insertManufacturer(t, boss.userId, {
      status: "new",
    });
    await t.mutation(internal.producerAgent.priority.sweep, {});
    await boss.as.mutation(api.producerAgent.settings.update, {
      enabled: true,
      discoveriesPerWeek: 0,
    });
    await t.mutation(internal.producerAgent.loop.tick, {});
    const draftId = await t.run(
      async (ctx) =>
        await ctx.db.insert("outreachMessages", {
          manufacturerId,
          step: "initial",
          variant: "B",
          status: "draft",
          subject: "Normele de deviz Termo Test în Devize",
          body: "…",
          vars: { firm: "Termo Test" },
          issues: [],
          edited: false,
          updatedAt: Date.now(),
        }),
    );
    const [line] = await boss.as.query(api.producerAgent.events.journal, {});
    expect(line?.kind).toBe("research_started");
    await boss.as.mutation(api.producerAgent.events.undo, {
      eventId: line?._id as Id<"agentEvents">,
    });
    await t.run(async (ctx) => {
      const [job] = await ctx.db.query("aiJobs").collect();
      expect(job).toMatchObject({ status: "failed", error: "cancelled" });
      expect((await ctx.db.get("outreachMessages", draftId))?.status).toBe(
        "rejected",
      );
    });
  });
});
