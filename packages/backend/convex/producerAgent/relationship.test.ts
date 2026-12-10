import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { emptyUsage } from "../ai/pricing";
import { insertManufacturer } from "../manufacturers/test.helper";
import { setup, signIn, type TestConvex } from "../test.helper";

// Made-up producers, addresses and replies only.

const DAY = 24 * 60 * 60 * 1000;
const savedKey = process.env.ANTHROPIC_API_KEY;

beforeEach(() => {
  // Follow-ups need no AI; without a key the hourly run does nothing else.
  delete process.env.ANTHROPIC_API_KEY;
});

afterEach(() => {
  if (savedKey === undefined) {
    delete process.env.ANTHROPIC_API_KEY;
  } else {
    process.env.ANTHROPIC_API_KEY = savedKey;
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
  await boss.as.mutation(api.producerAgent.settings.update, { enabled: true });
  return boss;
}

async function contactedFirm(
  t: TestConvex,
  adminId: Id<"users">,
  fields: Partial<Doc<"manufacturers">> = {},
) {
  return await insertManufacturer(t, adminId, {
    name: "Izotest",
    nameKey: "izotest",
    wave: 0,
    status: "contacted",
    normsStatus: "none_found",
    website: "https://www.izotest.example",
    mainProductsPhrase: "vata minerală",
    ...fields,
  });
}

async function sentEmail(
  t: TestConvex,
  adminId: Id<"users">,
  manufacturerId: Id<"manufacturers">,
  sentAt: number,
  step: Doc<"outreachMessages">["step"] = "initial",
) {
  return await t.run(
    async (ctx) =>
      await ctx.db.insert("outreachMessages", {
        manufacturerId,
        step,
        variant: "B",
        status: "sent",
        to: "office@izotest.example",
        subject: "Normele de deviz Izotest în Devize",
        body: "Bună ziua, ...",
        vars: {
          firm: "Izotest",
          mainProducts: "vata minerală",
          address: "office@izotest.example",
          addressSourceUrl: "https://www.izotest.example/contact",
        },
        issues: [],
        edited: false,
        updatedAt: sentAt,
        sentAt,
        sentBy: adminId,
        toSetAt: sentAt,
      }),
  );
}

async function messagesOf(t: TestConvex, manufacturerId: Id<"manufacturers">) {
  return await t.run(
    async (ctx) =>
      await ctx.db
        .query("outreachMessages")
        .withIndex("by_manufacturerId", (q) =>
          q.eq("manufacturerId", manufacturerId),
        )
        .collect(),
  );
}

async function hour(t: TestConvex) {
  await t.mutation(internal.producerAgent.loop.tick, {});
}

describe("follow-ups", () => {
  test("the first comes 7 days after the first email, once", async () => {
    const t = setup();
    const boss = await start(t);
    const due = await contactedFirm(t, boss.userId);
    const early = await contactedFirm(t, boss.userId, {
      name: "Devreme",
      nameKey: "devreme",
    });
    const firstSentAt = Date.now() - 8 * DAY;
    await sentEmail(t, boss.userId, due, firstSentAt);
    await sentEmail(t, boss.userId, early, Date.now() - 6 * DAY);

    await hour(t);
    await hour(t);

    const followups = (await messagesOf(t, due)).filter(
      (message) => message.step === "followup_1",
    );
    expect(followups).toHaveLength(1);
    expect(followups[0]).toMatchObject({
      status: "draft",
      to: "office@izotest.example",
      subject: "Re: Normele de deviz Izotest în Devize",
      vars: { followup: { firstSentAt } },
    });
    expect(followups[0]?.body).toContain("Revin la mesajul meu");
    expect(
      (await messagesOf(t, early)).some(
        (message) => message.step !== "initial",
      ),
    ).toBe(false);
    const journal = await boss.as.query(api.producerAgent.events.journal, {
      manufacturerId: due,
    });
    expect(journal[0]).toMatchObject({
      kind: "followup_drafted",
      detail: "followup_1",
      byAgent: true,
      canUndo: true,
    });
  });

  test("the second comes 21 days after, and 10 after the first follow-up", async () => {
    const t = setup();
    const boss = await start(t);
    const due = await contactedFirm(t, boss.userId);
    const recent = await contactedFirm(t, boss.userId, {
      name: "Recent",
      nameKey: "recent",
    });
    await sentEmail(t, boss.userId, due, Date.now() - 22 * DAY);
    await sentEmail(t, boss.userId, due, Date.now() - 11 * DAY, "followup_1");
    await sentEmail(t, boss.userId, recent, Date.now() - 22 * DAY);
    await sentEmail(t, boss.userId, recent, Date.now() - 5 * DAY, "followup_1");

    await hour(t);

    expect(
      (await messagesOf(t, due)).filter(
        (message) => message.step === "followup_2",
      ),
    ).toHaveLength(1);
    expect(
      (await messagesOf(t, recent)).some(
        (message) => message.step === "followup_2",
      ),
    ).toBe(false);

    // After the second, nothing more.
    await t.run(async (ctx) => {
      const second = (
        await ctx.db
          .query("outreachMessages")
          .withIndex("by_manufacturerId", (q) => q.eq("manufacturerId", due))
          .collect()
      ).find((message) => message.step === "followup_2");
      await ctx.db.patch("outreachMessages", second!._id, {
        status: "sent",
        sentAt: Date.now() - 20 * DAY,
      });
    });
    await hour(t);
    expect(await messagesOf(t, due)).toHaveLength(3);
  });

  test("none for a firm that answered, declined or asked to stop", async () => {
    const t = setup();
    const boss = await start(t);
    const replied = await contactedFirm(t, boss.userId, { status: "replied" });
    const declined = await contactedFirm(t, boss.userId, {
      name: "Nu",
      nameKey: "nu",
      status: "declined",
    });
    const stopped = await contactedFirm(t, boss.userId, {
      name: "Stop",
      nameKey: "stop",
    });
    for (const id of [replied, declined, stopped]) {
      await sentEmail(t, boss.userId, id, Date.now() - 8 * DAY);
    }
    await boss.as.mutation(api.manufacturers.outreach.suppress, {
      value: "@izotest.example",
    });

    await hour(t);

    for (const id of [replied, declined, stopped]) {
      expect(await messagesOf(t, id)).toHaveLength(1);
    }
  });

  test("undoing one rejects it, and it is not drafted again", async () => {
    const t = setup();
    const boss = await start(t);
    const due = await contactedFirm(t, boss.userId);
    await sentEmail(t, boss.userId, due, Date.now() - 8 * DAY);
    await hour(t);
    const [event] = await boss.as.query(api.producerAgent.events.journal, {
      manufacturerId: due,
    });
    await boss.as.mutation(api.producerAgent.events.undo, {
      eventId: event!._id,
    });
    await hour(t);
    const followups = (await messagesOf(t, due)).filter(
      (message) => message.step === "followup_1",
    );
    expect(followups.map((message) => message.status)).toEqual(["rejected"]);
  });
});

async function sortReply(
  t: TestConvex,
  boss: Awaited<ReturnType<typeof start>>,
  manufacturerId: Id<"manufacturers">,
  reply: {
    kind:
      | "interested"
      | "question"
      | "later"
      | "declined"
      | "stop"
      | "norms_sent"
      | "wrong_person"
      | "auto_reply"
      | "other";
    summary?: string;
    comeBackAt?: number;
    needsOwner?: boolean;
    answer?: string;
  },
  from?: string,
) {
  const state = await boss.as.mutation(internal.producerAgent.replies.begin, {
    manufacturerId,
  });
  return await t.mutation(internal.producerAgent.replies.save, {
    jobId: state.jobId,
    usage: emptyUsage,
    from,
    reply: {
      summary: "Rezumat.",
      needsOwner: false,
      ...reply,
    },
  });
}

describe("replies", () => {
  test("only super admins sort replies; the text is never kept", async () => {
    const t = setup();
    const boss = await start(t);
    const other = await signIn(t, { name: "Altcineva" });
    const id = await contactedFirm(t, boss.userId);
    await expect(
      other.as.mutation(internal.producerAgent.replies.begin, {
        manufacturerId: id,
      }),
    ).rejects.toThrow(/forbidden/);

    const firstSentAt = Date.now() - 3 * DAY;
    await sentEmail(t, boss.userId, id, firstSentAt);
    const state = await boss.as.mutation(internal.producerAgent.replies.begin, {
      manufacturerId: id,
    });
    expect(state).toMatchObject({
      firm: "Izotest",
      ourEmail: { subject: "Normele de deviz Izotest în Devize" },
    });
    const saved = await t.mutation(internal.producerAgent.replies.save, {
      jobId: state.jobId,
      usage: emptyUsage,
      reply: {
        kind: "question",
        summary: "Întreabă dacă profilul e gratuit.",
        needsOwner: false,
        answer: "Da, profilul e gratuit.",
      },
      from: "Ana@Izotest.example",
    });
    const replies = await boss.as.query(api.producerAgent.replies.list, {
      manufacturerId: id,
    });
    expect(replies).toHaveLength(1);
    expect(Object.keys(replies[0]!).sort()).toEqual([
      "_creationTime",
      "_id",
      "aiJobId",
      "answerId",
      "kind",
      "loggedBy",
      "manufacturerId",
      "needsOwner",
      "summary",
    ]);
    const answer = await t.run(
      async (ctx) => await ctx.db.get("outreachMessages", saved!.answerId!),
    );
    expect(answer).toMatchObject({
      step: "reply",
      status: "draft",
      to: "ana@izotest.example",
      subject: "Re: Normele de deviz Izotest în Devize",
      vars: { followup: { firstSentAt } },
    });
    expect(answer?.body).toContain("Da, profilul e gratuit.");
    expect(answer?.issues.map((issue) => issue.code)).toContain("ai_written");
    const job = await t.run(
      async (ctx) => await ctx.db.get("aiJobs", state.jobId),
    );
    expect(job).toMatchObject({ kind: "producer_reply", status: "succeeded" });
  });

  test("an answer withdraws the follow-ups and moves the firm to replied", async () => {
    const t = setup();
    const boss = await start(t);
    const id = await contactedFirm(t, boss.userId);
    await sentEmail(t, boss.userId, id, Date.now() - 8 * DAY);
    await hour(t);

    await sortReply(t, boss, id, { kind: "interested" });

    const manufacturer = await t.run(
      async (ctx) => await ctx.db.get("manufacturers", id),
    );
    expect(manufacturer?.status).toBe("replied");
    expect(manufacturer?.answeredAt).toBeNumber();
    expect(manufacturer?.lastAnsweredAt).toBeNumber();
    const followup = (await messagesOf(t, id)).find(
      (message) => message.step === "followup_1",
    );
    expect(followup?.status).toBe("rejected");
  });

  test("an automatic answer changes nothing", async () => {
    const t = setup();
    const boss = await start(t);
    const id = await contactedFirm(t, boss.userId);
    await sentEmail(t, boss.userId, id, Date.now() - 8 * DAY);
    await hour(t);

    await sortReply(t, boss, id, { kind: "auto_reply" });

    const manufacturer = await t.run(
      async (ctx) => await ctx.db.get("manufacturers", id),
    );
    expect(manufacturer).toMatchObject({ status: "contacted" });
    expect(manufacturer?.answeredAt).toBeUndefined();
    const followup = (await messagesOf(t, id)).find(
      (message) => message.step === "followup_1",
    );
    expect(followup?.status).toBe("draft");
  });

  test("stop suppresses the address, takes back every email and declines", async () => {
    const t = setup();
    const boss = await start(t);
    const id = await contactedFirm(t, boss.userId);
    await sentEmail(t, boss.userId, id, Date.now() - 8 * DAY);
    await hour(t);

    await sortReply(t, boss, id, {
      kind: "stop",
      answer: "Ne pare rău.",
    });

    const manufacturer = await t.run(
      async (ctx) => await ctx.db.get("manufacturers", id),
    );
    expect(manufacturer?.status).toBe("declined");
    const suppressed = await t.run(
      async (ctx) => await ctx.db.query("suppressionList").collect(),
    );
    expect(suppressed).toMatchObject([
      { value: "office@izotest.example", reason: "stop", manufacturerId: id },
    ]);
    const messages = await messagesOf(t, id);
    expect(messages.some((message) => message.step === "reply")).toBe(false);
    expect(
      messages.find((message) => message.step === "followup_1")?.status,
    ).toBe("rejected");
  });

  test("a job stopped meanwhile saves nothing", async () => {
    const t = setup();
    const boss = await start(t);
    const id = await contactedFirm(t, boss.userId);
    const state = await boss.as.mutation(internal.producerAgent.replies.begin, {
      manufacturerId: id,
    });
    await t.mutation(internal.producerAgent.replies.fail, {
      jobId: state.jobId,
      error: "rate_limited",
      usage: emptyUsage,
    });
    const saved = await t.mutation(internal.producerAgent.replies.save, {
      jobId: state.jobId,
      usage: emptyUsage,
      reply: { kind: "declined", summary: "Nu.", needsOwner: false },
    });
    expect(saved).toBeNull();
    const manufacturer = await t.run(
      async (ctx) => await ctx.db.get("manufacturers", id),
    );
    expect(manufacturer?.status).toBe("contacted");
  });
});

describe("the relationship", () => {
  test("says where the firm stands and what comes next", async () => {
    const t = setup();
    const boss = await start(t);
    const id = await contactedFirm(t, boss.userId);
    const sentAt = Date.now() - 2 * DAY;
    await sentEmail(t, boss.userId, id, sentAt);

    const waiting = await boss.as.query(api.producerAgent.relationship.get, {
      manufacturerId: id,
    });
    expect(waiting).toMatchObject({
      stage: "contacted",
      next: { step: "wait_reply", at: sentAt + 7 * DAY },
    });
    expect(waiting?.timeline.map((entry) => entry.kind).sort()).toEqual([
      "email",
      "found",
    ]);

    await sortReply(t, boss, id, {
      kind: "question",
      needsOwner: true,
      answer: "Mulțumesc, revine fondatorul cu detalii.",
    });
    const asked = await boss.as.query(api.producerAgent.relationship.get, {
      manufacturerId: id,
    });
    expect(asked).toMatchObject({
      stage: "talking",
      next: { step: "approve_answer" },
    });
    expect(asked?.timeline[0]).toMatchObject({
      kind: "reply",
      replyKind: "question",
      needsOwner: true,
    });

    const comeBackAt = Date.now() + 30 * DAY;
    await t.run(async (ctx) => {
      for (const message of await ctx.db.query("outreachMessages").collect()) {
        if (message.step === "reply") {
          await ctx.db.delete("outreachMessages", message._id);
        }
      }
    });
    await sortReply(t, boss, id, { kind: "later", comeBackAt });
    const later = await boss.as.query(api.producerAgent.relationship.get, {
      manufacturerId: id,
    });
    expect(later?.next).toEqual({ step: "come_back", at: comeBackAt });
  });
});

describe("the dossier in the first email", () => {
  test("a draft nobody edited offers the sample norm once it is ready", async () => {
    const t = setup();
    const boss = await start(t);
    const id = await contactedFirm(t, boss.userId, {
      status: "review",
      researchedAt: Date.now(),
      technicalDocs: [
        {
          title: "Fișa tehnică IzoPlus",
          url: "https://izotest.example/ft.pdf",
        },
      ],
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("manufacturerContacts", {
        manufacturerId: id,
        kind: "generic",
        email: "office@izotest.example",
        sourceUrl: "https://www.izotest.example/contact",
        sourceVerified: true,
        origin: "research",
      });
    });
    await t.run(async (ctx) => {
      const { draftInitialEmail } = await import("../manufacturers/drafts");
      const manufacturer = await ctx.db.get("manufacturers", id);
      await draftInitialEmail(ctx, manufacturer!);
    });
    const [before] = await messagesOf(t, id);
    expect(before?.body).not.toContain("normă-exemplu");

    await boss.as.mutation(api.producerAgent.dossiers.prepare, {
      manufacturerId: id,
    });
    const reading = await boss.as.query(api.producerAgent.dossiers.get, {
      manufacturerId: id,
    });
    const jobId = reading?.aiJobId as Id<"aiJobs">;
    await t.mutation(internal.producerAgent.dossiers.begin, { jobId });
    await t.mutation(internal.producerAgent.dossiers.save, {
      jobId,
      usage: emptyUsage,
      norm: {
        product: { name: "IzoPlus 100" },
        norm: { code: "IZP-01", title: "Termoizolare", unit: "mp" },
        resources: [
          { kind: "material", name: "IzoPlus 100", unit: "mp", quantity: 1.05 },
        ],
        sourcePages: [2],
        conditions: [],
        checks: [],
      },
    });
    const [after] = await messagesOf(t, id);
    expect(after?.vars.dossier).toEqual({ sample: "IzoPlus 100" });
    expect(after?.body).toContain("o normă-exemplu pentru IzoPlus 100");
  });
});
