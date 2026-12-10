import { describe, expect, test } from "bun:test";
import {
  dossierParagraph,
  lintEmail,
  renderFollowupEmail,
  renderReplyEmail,
} from "../../manufacturers/lib/emailTemplate";
import { cleanReply, scrubContacts } from "./replies";

// Made-up firms and texts only.

const sender = {
  firstName: "Ana",
  lastName: "Pop",
  phone: "0700 000 000",
  privacyUrl: "https://app.devize.test/confidentialitate",
};

const vars = {
  firm: "Izotest",
  mainProducts: "vata minerală",
  address: "office@izotest.example",
  addressSourceUrl: "https://www.izotest.example/contact",
};

describe("the dossier in an email", () => {
  test("leaves out counts below three and offers the sample only without norms", () => {
    expect(dossierParagraph("A", { firm: "Izotest" })).toBe("");
    expect(
      dossierParagraph("A", {
        firm: "Izotest",
        dossier: { firms: 2, searchers: 1, sample: "IzoPlus 100" },
      }),
    ).toBe("");
    expect(
      dossierParagraph("B", {
        firm: "Izotest",
        dossier: { firms: 12, searchers: 4, sample: "IzoPlus 100" },
      }),
    ).toBe(
      "În ultimele trei luni, 12 firme au pus produse Izotest în devizele lor din Devize, iar 4 au căutat norme pentru ele. Ca să vedeți cum ar arăta, am scris deja, din fișa tehnică publică, o normă-exemplu pentru IzoPlus 100; v-o trimit dacă vă interesează.\n\n",
    );
    expect(
      dossierParagraph("B", {
        firm: "Izotest",
        dossier: { searchers: 21 },
      }),
    ).toBe(
      "În ultimele trei luni, 21 de firme au căutat în Devize norme pentru produse Izotest și nu le-au găsit.\n\n",
    );
  });
});

describe("follow-ups and answers", () => {
  test("a follow-up goes in the first email's thread and keeps the rules", () => {
    const email = renderFollowupEmail(
      "followup_1",
      "B",
      {
        ...vars,
        followup: {
          firstSentAt: Date.UTC(2026, 10, 3, 9),
          subject: "Normele de deviz Izotest în Devize",
        },
      },
      sender,
    );
    expect(email.subject).toBe("Re: Normele de deviz Izotest în Devize");
    expect(email.body).toContain("Revin la mesajul meu din 3 noiembrie 2026");
    expect(email.body).toContain("pentru vata minerală");
    expect(lintEmail({ ...email, to: vars.address })).toEqual([]);

    const last = renderFollowupEmail(
      "followup_2",
      "A",
      {
        ...vars,
        followup: { firstSentAt: Date.UTC(2026, 10, 3, 9), subject: "Re: X" },
      },
      sender,
    );
    expect(last.subject).toBe("Re: X");
    expect(last.body).toContain("ultima dată");
    expect(lintEmail({ ...last, to: vars.address })).toEqual([]);
  });

  test("an answer keeps Claude's text as written, between greeting and signature", () => {
    const email = renderReplyEmail(
      {
        ...vars,
        answer: "Vă trimit detaliile {mâine}.",
        followup: { firstSentAt: 0, subject: "Normele de deviz Izotest" },
      },
      sender,
    );
    expect(email.subject).toBe("Re: Normele de deviz Izotest");
    expect(email.body).toStartWith(
      "Bună ziua,\n\nVă trimit detaliile {mâine}.",
    );
    expect(email.body).toContain("Fondator, Devize");
    expect(email.body).toContain("răspundeți „stop”");
  });
});

describe("sorting a reply", () => {
  const now = Date.UTC(2026, 11, 10, 12);

  test("strips addresses and phones from the summary", () => {
    expect(
      scrubContacts("Scrie la ana@izotest.example sau +40 721 000 000."),
    ).toBe("Scrie la [adresă] sau [telefon].");
    expect(
      cleanReply(
        {
          kind: "question",
          summary: "Întreabă dacă e gratuit; tel. 0721.000.000",
          comeBackOn: "2027-01-15",
          needsOwner: false,
          answer: " Da, profilul e gratuit. ",
        },
        now,
      ),
    ).toEqual({
      kind: "question",
      summary: "Întreabă dacă e gratuit; tel. [telefon]",
      needsOwner: false,
      answer: "Da, profilul e gratuit.",
    });
  });

  test("keeps a date only for later, in the future, and no answer to a stop", () => {
    const later = cleanReply(
      {
        kind: "later",
        summary: "Revenim după sărbători.",
        comeBackOn: "2027-01-15",
        needsOwner: false,
        answer: "Mulțumesc, revin atunci.",
      },
      now,
    );
    // Midnight in Romania, 22:00 UTC the day before.
    expect(later.comeBackAt).toBe(Date.UTC(2027, 0, 14, 22));
    expect(
      cleanReply(
        {
          kind: "later",
          summary: "x",
          comeBackOn: "2020-01-01",
          needsOwner: false,
          answer: null,
        },
        now,
      ).comeBackAt,
    ).toBeUndefined();
    expect(
      cleanReply(
        {
          kind: "stop",
          summary: "Cer să nu le mai scriem.",
          comeBackOn: null,
          needsOwner: false,
          answer: "Ne pare rău.",
        },
        now,
      ).answer,
    ).toBeUndefined();
  });
});
