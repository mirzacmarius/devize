import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { emptyUsage } from "../ai/pricing";
import { checkEmail } from "../manufacturers/drafts";
import { insertManufacturer } from "../manufacturers/test.helper";
import { setup, signIn, type TestConvex } from "../test.helper";
import { deleteAgentRows } from "./cleanup";

// Made-up producers, addresses, replies and sample norm only.

const SITE = "https://devize.example";
const DAY = 24 * 60 * 60 * 1000;
const saved = {
  key: process.env.ANTHROPIC_API_KEY,
  site: process.env.SITE_URL,
};

beforeEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
  process.env.SITE_URL = SITE;
});

afterEach(() => {
  for (const [name, value] of [
    ["ANTHROPIC_API_KEY", saved.key],
    ["SITE_URL", saved.site],
  ] as const) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

async function start(t: TestConvex) {
  const boss = await signIn(t, { name: "Admin", superadmin: true });
  await t.run(async (ctx) => {
    await ctx.db.insert("outreachSettings", {
      firstName: "Ana",
      lastName: "Pop",
      phone: "0700 000 000",
      updatedBy: boss.userId,
    });
  });
  const id = await insertManufacturer(t, boss.userId, {
    name: "Termotest",
    nameKey: "termotest",
    wave: 0,
    status: "contacted",
    normsStatus: "none_found",
    website: "https://www.termotest.example",
    mainProductsPhrase: "plăci termoizolante",
  });
  await t.run(async (ctx) => {
    await ctx.db.insert("outreachMessages", {
      manufacturerId: id,
      step: "initial",
      variant: "B",
      status: "sent",
      to: "office@termotest.example",
      subject: "Normele de deviz Termotest în Devize",
      body: "Bună ziua, ...",
      vars: { firm: "Termotest", address: "office@termotest.example" },
      issues: [],
      edited: false,
      updatedAt: Date.now() - 3 * DAY,
      sentAt: Date.now() - 3 * DAY,
      sentBy: boss.userId,
      toSetAt: Date.now() - 3 * DAY,
    });
  });
  return { boss, id };
}

async function sortReply(
  t: TestConvex,
  boss: Awaited<ReturnType<typeof start>>["boss"],
  manufacturerId: Id<"manufacturers">,
  kind: Doc<"producerReplies">["kind"],
  from = "Tehnic@Termotest.example",
) {
  const state = await boss.as.mutation(internal.producerAgent.replies.begin, {
    manufacturerId,
  });
  const result = await t.mutation(internal.producerAgent.replies.save, {
    jobId: state.jobId,
    usage: emptyUsage,
    from,
    reply: {
      kind,
      summary: "Rezumat.",
      needsOwner: false,
      answer: "Mulțumesc pentru răspuns.",
    },
  });
  return result?.answerId
    ? await t.run(
        async (ctx) => await ctx.db.get("outreachMessages", result.answerId!),
      )
    : null;
}

async function presentationsOf(
  t: TestConvex,
  manufacturerId: Id<"manufacturers">,
) {
  return await t.run(
    async (ctx) =>
      await ctx.db
        .query("producerPresentations")
        .withIndex("by_manufacturerId", (q) =>
          q.eq("manufacturerId", manufacturerId),
        )
        .collect(),
  );
}

describe("the answer to a firm that shows interest", () => {
  test("links to its presentation and to claiming the profile", async () => {
    const t = setup();
    const { boss, id } = await start(t);
    const answer = await sortReply(t, boss, id, "interested");

    const [presentation] = await presentationsOf(t, id);
    expect(presentation).toMatchObject({ views: 0, createdBy: boss.userId });
    const links = await t.run(
      async (ctx) =>
        await ctx.db
          .query("claimLinks")
          .withIndex("by_manufacturerId", (q) => q.eq("manufacturerId", id))
          .collect(),
    );
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ email: "tehnic@termotest.example" });

    expect(answer?.to).toBe("tehnic@termotest.example");
    expect(answer?.vars.claim).toMatchObject({
      email: "tehnic@termotest.example",
      url: `${SITE}/claim/${links[0]!.token}`,
    });
    expect(answer?.body).toContain(`${SITE}/prezentare/${presentation!.token}`);
    expect(answer?.body).toContain(`${SITE}/claim/${links[0]!.token}`);
    expect(answer?.body).toContain(
      "pentru cine intră în Devize cu adresa tehnic@termotest.example",
    );
    const codes = answer?.issues.map((issue) => issue.code);
    expect(codes).not.toContain("placeholder");
    expect(codes).not.toContain("claim_link_mismatch");

    // Sorting another reply reuses the link and the claim link.
    await sortReply(t, boss, id, "interested");
    expect(await presentationsOf(t, id)).toHaveLength(1);
  });

  test("a question gets the presentation, without a claim link", async () => {
    const t = setup();
    const { boss, id } = await start(t);
    const answer = await sortReply(t, boss, id, "question");
    expect(await presentationsOf(t, id)).toHaveLength(1);
    expect(answer?.vars.claim).toBeUndefined();
    expect(answer?.body).toContain(`${SITE}/prezentare/`);
    expect(answer?.body).not.toContain("/claim/");
  });

  test("other answers present nothing", async () => {
    const t = setup();
    const { boss, id } = await start(t);
    for (const kind of ["later", "wrong_person", "norms_sent"] as const) {
      const answer = await sortReply(t, boss, id, kind);
      expect(answer?.body).not.toContain("/prezentare/");
    }
    expect(await presentationsOf(t, id)).toHaveLength(0);
  });

  test("the claim link must go to the address it was made for", async () => {
    const t = setup();
    const { boss, id } = await start(t);
    const answer = await sortReply(t, boss, id, "interested");
    const issues = await t.run(
      async (ctx) =>
        await checkEmail(ctx, id, {
          subject: answer!.subject,
          body: answer!.body,
          to: "office@termotest.example",
          step: "reply",
          vars: answer!.vars,
        }),
    );
    expect(issues).toContainEqual({
      code: "claim_link_mismatch",
      level: "error",
      detail: "tehnic@termotest.example",
    });
  });

  test("a suppressed address or a claimed profile gets no claim link", async () => {
    const t = setup();
    const { boss, id } = await start(t);
    await t.run(async (ctx) => {
      await ctx.db.patch("manufacturers", id, { claimStatus: "claimed" });
    });
    const answer = await sortReply(t, boss, id, "interested");
    expect(answer?.vars.claim).toBeUndefined();
    expect(answer?.body).toContain(`${SITE}/prezentare/`);
  });

  test("without SITE_URL the placeholder blocks approval", async () => {
    const t = setup();
    const { boss, id } = await start(t);
    delete process.env.SITE_URL;
    const answer = await sortReply(t, boss, id, "question");
    expect(answer?.body).toContain("{link prezentare}");
    expect(answer?.issues).toContainEqual(
      expect.objectContaining({ code: "placeholder", level: "error" }),
    );
  });
});

describe("the presentation page", () => {
  async function withPresentation(t: TestConvex) {
    const { boss, id } = await start(t);
    const { url } = await boss.as.mutation(
      api.producerAgent.presentations.create,
      { manufacturerId: id },
    );
    const token = url!.split("/").pop()!;
    return { boss, id, token };
  }

  test("shows only the counts from 3 and the sample's product", async () => {
    const t = setup();
    const { id, token } = await withPresentation(t);
    const anyone = await signIn(t, { name: "Ion" });
    expect(
      await anyone.as.query(api.producerAgent.presentations.view, { token }),
    ).toEqual({
      status: "open",
      firm: "Termotest",
      manufacturerId: id,
      claimed: false,
    });

    await t.run(async (ctx) => {
      await ctx.db.insert("agentScores", {
        manufacturerId: id,
        score: 70,
        parts: [],
        demand: { resourceFirms: 5, searchFirms: 2, searches: 9 },
        computedAt: Date.now(),
      });
      await ctx.db.insert("agentDossiers", {
        manufacturerId: id,
        status: "ready",
        norm: {
          product: { name: "Termo Test Placă 100" },
          norm: {
            code: "TT-01A01",
            title: "Placare cu Termo Test Placă 100",
            unit: "mp",
          },
          resources: [
            {
              kind: "material",
              name: "Termo Test Placă 100",
              unit: "mp",
              quantity: 1.05,
            },
            { kind: "labor", name: "Montator", unit: "ore", quantity: 0.4 },
          ],
          sourcePages: [2],
          conditions: [],
          checks: [],
        },
        demand: { resourceFirms: 5, searchFirms: 2, searches: 9 },
        updatedAt: Date.now(),
      });
    });
    expect(
      await t.query(api.producerAgent.presentations.view, { token }),
    ).toEqual({
      status: "open",
      firm: "Termotest",
      manufacturerId: id,
      claimed: false,
      firms: 5,
      sample: { product: "Termo Test Placă 100", resources: 2 },
    });
  });

  test("a made-up, expired or declined link shows nothing", async () => {
    const t = setup();
    const { id, token } = await withPresentation(t);
    expect(
      await t.query(api.producerAgent.presentations.view, {
        token: "0".repeat(48),
      }),
    ).toBeNull();
    expect(
      await t.query(api.producerAgent.presentations.view, { token: "x" }),
    ).toBeNull();

    const [row] = await presentationsOf(t, id);
    await t.run(async (ctx) => {
      await ctx.db.patch("producerPresentations", row!._id, {
        expiresAt: Date.now() - 1,
      });
    });
    expect(
      await t.query(api.producerAgent.presentations.view, { token }),
    ).toEqual({ status: "expired", firm: "Termotest" });

    await t.run(async (ctx) => {
      await ctx.db.patch("manufacturers", id, { status: "declined" });
    });
    expect(
      await t.query(api.producerAgent.presentations.view, { token }),
    ).toBeNull();
  });

  test("counts a visit once per half hour and notes the first", async () => {
    const t = setup();
    const { boss, id, token } = await withPresentation(t);

    // The super admin checking the page doesn't count.
    await boss.as.mutation(api.producerAgent.presentations.noteView, { token });
    expect((await presentationsOf(t, id))[0]?.views).toBe(0);

    await t.mutation(api.producerAgent.presentations.noteView, { token });
    await t.mutation(api.producerAgent.presentations.noteView, { token });
    let [row] = await presentationsOf(t, id);
    expect(row?.views).toBe(1);
    expect(row?.firstViewedAt).toBeNumber();

    await t.run(async (ctx) => {
      await ctx.db.patch("producerPresentations", row!._id, {
        lastViewedAt: Date.now() - 31 * 60 * 1000,
      });
    });
    await t.mutation(api.producerAgent.presentations.noteView, { token });
    [row] = await presentationsOf(t, id);
    expect(row?.views).toBe(2);

    const events = await t.run(
      async (ctx) =>
        await ctx.db
          .query("agentEvents")
          .withIndex("by_kind", (q) => q.eq("kind", "presentation_viewed"))
          .collect(),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ manufacturerId: id, firm: "Termotest" });

    expect(
      await boss.as.query(api.producerAgent.presentations.forManufacturer, {
        manufacturerId: id,
      }),
    ).toMatchObject({ url: `${SITE}/prezentare/${token}`, views: 2 });
  });

  test("only super admins make or see the link", async () => {
    const t = setup();
    const { boss, id, token } = await withPresentation(t);
    const anyone = await signIn(t, { name: "Ion" });
    await expect(
      anyone.as.mutation(api.producerAgent.presentations.create, {
        manufacturerId: id,
      }),
    ).rejects.toThrow(/forbidden/);
    await expect(
      anyone.as.query(api.producerAgent.presentations.forManufacturer, {
        manufacturerId: id,
      }),
    ).rejects.toThrow(/forbidden/);
    const again = await boss.as.mutation(
      api.producerAgent.presentations.create,
      { manufacturerId: id },
    );
    expect(again.url).toBe(`${SITE}/prezentare/${token}`);
  });

  test("goes with the Producător", async () => {
    const t = setup();
    const { id } = await withPresentation(t);
    await t.run(async (ctx) => {
      await deleteAgentRows(ctx, id);
    });
    expect(await presentationsOf(t, id)).toHaveLength(0);
  });
});
