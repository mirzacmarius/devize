import { romanianDate } from "../../lib/dates";
import { isEmail } from "./text";

// The first email to a Producător, from the outreach plan. Only the parts in
// braces change from one company to the next; whatever stays in braces blocks
// approval until someone fills it in.
const subjectTemplate = "Normele de deviz {Firma} în Devize";

const requestWithNorms =
  "Ne puteți trimite normele de deviz pe care le aveți deja, așa cum le-ați dat programelor de devize (PDF, Word sau Excel), și acordul să le folosim în Devize, cu {Firma} menționată ca sursă? Le digitizăm noi și vi le arătăm spre verificare înainte să apară în aplicație.";

const requestWithoutNorms =
  "Nu am găsit norme de deviz publice pentru {produsele principale}, așa că în devize ele apar de obicei prin articole generice din indicatoarele vechi. Dacă aveți norme sau consumuri specifice, chiar și interne, ne ajută mult să le primim. Dacă nu aveți, vi le propunem noi pornind de la fișele tehnice publice, iar echipa voastră tehnică doar le validează, fără costuri.";

const bodyTemplate = `Bună ziua,

Sunt {Prenume}, fondatorul Devize, o aplicație web în care constructorii și proiectanții își fac devizele cu norme puse la dispoziție de producători și cu prețuri actualizate din Dedeman, Leroy Merlin, Hornbach și BRICO.

{Fraza personalizată}

{Dosarul}{Cererea}

În schimb, {Firma} primește gratuit un profil de producător: își administrează normele și produsele și vede în câte devize sunt folosite.

Dacă nu sunteți persoana potrivită, vă rog să-mi spuneți cui să scriu.

Mulțumesc,
{Prenume} {Nume}
Fondator, Devize · {telefon}

{Nota}`;

const noteForAddress =
  "Am găsit adresa {adresa} pe {pagina sursă}. Dacă nu doriți alte mesaje de la Devize, răspundeți „stop” și nu vă mai scriem. Cum folosim datele de contact: {link politica de confidențialitate}.";

const noteForForm =
  "Vă scriu prin formularul de contact de pe {pagina sursă}. Dacă nu doriți alte mesaje de la Devize, răspundeți „stop” și nu vă mai scriem. Cum folosim datele de contact: {link politica de confidențialitate}.";

export type EmailVariant = "A" | "B";

export type ThanksVars = {
  claimEmail: string;
  claimUrl?: string;
  claimExpiresAt?: number;
  articles?: number;
  variants?: number;
  totals?: { compared: number; differing: number };
  consentRecorded: boolean;
};

// What the agent's dossier adds to an email (ADR 0062): how many firms put
// the producer's products in their devize, how many searched for its norms,
// and the product its sample norm was written for.
export type DossierVars = {
  firms?: number;
  searchers?: number;
  sample?: string;
};

// The first email a follow-up comes back to.
export type FollowupVars = {
  firstSentAt: number;
  subject: string;
};

export type TemplateVars = {
  firm: string;
  personalization?: string;
  mainProducts?: string;
  address?: string;
  addressSourceUrl?: string;
  thanks?: ThanksVars;
  dossier?: DossierVars;
  followup?: FollowupVars;
  // The answer Claude drafted to a firm's reply, without greeting or
  // signature, which the template adds.
  answer?: string;
  // For a firm that showed interest or asked something: the page presenting
  // Devize to it, and for one that is interested, a claim link for the
  // address the answer goes to (ADR 0058).
  presentation?: PresentationVars;
  claim?: ClaimVars;
};

// Missing urls mean the app's SITE_URL isn't set; the placeholder left in
// the email then blocks approval.
export type PresentationVars = { url?: string };

export type ClaimVars = { email: string; url?: string; expiresAt: number };

export type Sender = {
  firstName?: string;
  lastName?: string;
  phone?: string;
  privacyUrl?: string;
};

function fill(template: string, values: Record<string, string | undefined>) {
  return template.replace(/\{([^{}]+)\}/g, (placeholder, name: string) => {
    const value = values[name]?.trim();
    return value ? value : placeholder;
  });
}

/**
 * Renders the first email. Variant A asks for norms the manufacturer already
 * has; variant B, for one without public norms, offers to write them.
 * `addressSourceUrl` without `address` means the message goes through the
 * contact form on that page.
 */
export function renderInitialEmail(
  variant: EmailVariant,
  vars: TemplateVars,
  sender: Sender,
): { subject: string; body: string } {
  const body = bodyTemplate
    .replace("{Dosarul}", dossierParagraph(variant, vars))
    .replace(
      "{Cererea}",
      variant === "A" ? requestWithNorms : requestWithoutNorms,
    )
    .replace("{Nota}", noteFor(vars));
  const values = templateValues(vars, sender);
  return {
    subject: fill(subjectTemplate, values),
    body: fill(body, values),
  };
}

function noteFor(vars: TemplateVars) {
  return !vars.address && vars.addressSourceUrl ? noteForForm : noteForAddress;
}

function templateValues(vars: TemplateVars, sender: Sender) {
  return {
    Firma: vars.firm,
    "Fraza personalizată": vars.personalization,
    "produsele principale": vars.mainProducts,
    adresa: vars.address,
    "pagina sursă": vars.addressSourceUrl,
    Prenume: sender.firstName,
    Nume: sender.lastName,
    telefon: sender.phone,
    "link politica de confidențialitate": sender.privacyUrl,
  };
}

// Counts below this stay out of an email: they say little and could point
// at a single firm.
export const DEMAND_SHOWN_FROM = 3;

/**
 * What the dossier tells the firm, as a paragraph that ends in a blank line,
 * or nothing: how many firms use or look for its products in Devize, and for
 * a firm without norms, that a sample norm is ready. Values come from
 * Devize's own counts and the firm's public data sheet, never from the
 * model's prose.
 */
export function dossierParagraph(
  variant: EmailVariant,
  vars: Pick<TemplateVars, "firm" | "dossier">,
): string {
  const dossier = vars.dossier;
  if (!dossier) {
    return "";
  }
  const sentences: string[] = [];
  const firms = (dossier.firms ?? 0) >= DEMAND_SHOWN_FROM ? dossier.firms : 0;
  const searchers =
    (dossier.searchers ?? 0) >= DEMAND_SHOWN_FROM ? dossier.searchers : 0;
  if (firms && searchers) {
    sentences.push(
      `În ultimele trei luni, ${countOf(firms, "firmă", "firme")} au pus produse ${vars.firm} în devizele lor din Devize, iar ${searchers} au căutat norme pentru ele.`,
    );
  } else if (firms) {
    sentences.push(
      `În ultimele trei luni, ${countOf(firms, "firmă", "firme")} au pus produse ${vars.firm} în devizele lor din Devize.`,
    );
  } else if (searchers) {
    sentences.push(
      `În ultimele trei luni, ${countOf(searchers, "firmă", "firme")} au căutat în Devize norme pentru produse ${vars.firm} și nu le-au găsit.`,
    );
  }
  if (variant === "B" && dossier.sample?.trim()) {
    sentences.push(
      `Ca să vedeți cum ar arăta, am scris deja, din fișa tehnică publică, o normă-exemplu pentru ${dossier.sample.trim()}; v-o trimit dacă vă interesează.`,
    );
  }
  return sentences.length > 0 ? `${sentences.join(" ")}\n\n` : "";
}

// The two follow-ups, 7 and 21 days after the first email (ADR 0062). Short,
// in the same thread, with the same opt-out; the second says it is the last.
const followupRequest = {
  A: "Dacă ne trimiteți normele de deviz pe care le aveți deja (PDF, Word sau Excel), le digitizăm noi și vi le arătăm spre verificare înainte să apară în Devize.",
  B: "Dacă aveți norme sau consumuri specifice pentru {produsele principale}, ne ajută mult să le primim. Dacă nu, vi le propunem noi din fișele tehnice publice, iar echipa voastră doar le validează.",
} as const;

const followupBodies = {
  followup_1: `Bună ziua,

Revin la mesajul meu din {data primului email} despre normele de deviz {Firma}. {Cererea}

{Dosarul}Dacă nu sunteți persoana potrivită, vă rog să-mi spuneți cui să scriu.

Mulțumesc,
{Prenume} {Nume}
Fondator, Devize · {telefon}

{Nota}`,
  followup_2: `Bună ziua,

Vă scriu ultima dată despre normele de deviz {Firma}, după mesajul din {data primului email}. {Cererea}

{Dosarul}Dacă acum nu e momentul, nu vă mai scriu pe această temă; ne găsiți oricând răspunzând la acest mesaj.

Mulțumesc,
{Prenume} {Nume}
Fondator, Devize · {telefon}

{Nota}`,
} as const;

/** "Re: " before a subject that doesn't have it yet. */
export function replySubject(subject: string): string {
  return /^re:/i.test(subject.trim())
    ? subject.trim()
    : `Re: ${subject.trim()}`;
}

/**
 * Renders a follow-up to the first email, in its thread: the same request,
 * shorter, the dossier's counts, and the same note on the address.
 */
export function renderFollowupEmail(
  step: "followup_1" | "followup_2",
  variant: EmailVariant,
  vars: TemplateVars,
  sender: Sender,
): { subject: string; body: string } {
  const body = followupBodies[step]
    .replace("{Cererea}", followupRequest[variant])
    .replace("{Dosarul}", dossierParagraph(variant, vars))
    .replace("{Nota}", noteFor(vars));
  const values = {
    ...templateValues(vars, sender),
    "data primului email": vars.followup
      ? letterDate(vars.followup.firstSentAt)
      : undefined,
  };
  return {
    subject: vars.followup
      ? replySubject(vars.followup.subject)
      : fill(subjectTemplate, values),
    body: fill(body, values),
  };
}

const answerBodyTemplate = `Bună ziua,

{Răspunsul}

{Prezentarea}{Revendicarea}Mulțumesc,
{Prenume} {Nume}
Fondator, Devize · {telefon}

Dacă nu doriți alte mesaje de la Devize, răspundeți „stop” și nu vă mai scriem. Cum folosim datele de contact: {link politica de confidențialitate}.`;

const presentationParagraph =
  "Am pregătit pentru {Firma} o pagină scurtă care arată cum funcționează Devize pentru producători: {link prezentare}\n\n";

const claimParagraph =
  "Când vreți să începeți, revendicați profilul {Firma} din Devize. Linkul de mai jos funcționează o singură dată, până pe {data linkului}, pentru cine intră în Devize cu adresa {adresa de revendicare}:\n{link de revendicare}\n\n";

/**
 * Renders the answer to a firm's reply: the text Claude drafted, between the
 * fixed greeting and the signature with the opt-out, and for a firm that
 * showed interest, the links to its presentation and to claiming its
 * profile. A person reads and approves it like every other email.
 */
export function renderReplyEmail(
  vars: TemplateVars,
  sender: Sender,
): { subject: string; body: string } {
  const answer = vars.answer?.trim();
  const values = {
    ...templateValues(vars, sender),
    "link prezentare": vars.presentation?.url,
    "adresa de revendicare": vars.claim?.email,
    "link de revendicare": vars.claim?.url,
    "data linkului": vars.claim ? letterDate(vars.claim.expiresAt) : undefined,
  };
  const body = answerBodyTemplate
    .replace("{Prezentarea}", vars.presentation ? presentationParagraph : "")
    .replace("{Revendicarea}", vars.claim ? claimParagraph : "");
  return {
    subject: vars.followup
      ? replySubject(vars.followup.subject)
      : fill(subjectTemplate, values),
    // The answer goes in after filling, so braces in it stay as written.
    body: fill(body, values).replace("{Răspunsul}", answer || "{Răspunsul}"),
  };
}

export type MessageStep =
  "initial" | "followup_1" | "followup_2" | "thanks" | "reply";

/** Renders an email of any step but the thank-you from its saved values. */
export function renderOutreachEmail(
  step: Exclude<MessageStep, "thanks">,
  variant: EmailVariant,
  vars: TemplateVars,
  sender: Sender,
): { subject: string; body: string } {
  switch (step) {
    case "initial":
      return renderInitialEmail(variant, vars, sender);
    case "followup_1":
    case "followup_2":
      return renderFollowupEmail(step, variant, vars, sender);
    case "reply":
      return renderReplyEmail(vars, sender);
  }
}

// The answer to a Producător that sent its norms, with the link that lets
// the person who sent them claim its profile (ADR 0018). Norms also come
// without our first email, so it doesn't pretend to be a reply.
const thanksSubjectTemplate = "Mulțumesc pentru normele de deviz {Firma}";

const thanksBodyTemplate = `Bună ziua,

Vă mulțumesc pentru normele de deviz {Firma}. {Stadiul normelor}

{Calculele}{Acordul}Vă invit și să revendicați profilul {Firma} din Devize: acolo confirmați normele, adăugați altele noi și vă invitați colegii. Linkul de mai jos funcționează o singură dată, până pe {data linkului}, pentru cine intră în Devize cu adresa {adresa}:
{link de revendicare}

Mulțumesc,
{Prenume} {Nume}
Fondator, Devize · {telefon}

Dacă nu doriți alte mesaje de la Devize, răspundeți „stop” și nu vă mai scriem. Cum folosim datele de contact: {link politica de confidențialitate}.`;

const askConsent =
  "Dacă nu mi-ați scris deja că sunteți de acord, vă rog să-mi confirmați printr-un răspuns că le putem publica în Devize, cu {Firma} menționată ca sursă.\n\n";

// The quality report the outreach plan promised: what a producer would want
// to fix in their next edition, said so that it doesn't read as a complaint.
const totalsNote =
  "Am verificat și calculele: la {diferite} din cele {comparate} cu prețuri unitare, totalul tipărit nu iese din cantitățile și prețurile din tabel. Pentru Devize nu contează, fiindcă folosim doar consumurile și luăm prețurile din magazine. Vă spun doar ca să știți, pentru o ediție nouă.\n\n";

const months = [
  "ianuarie",
  "februarie",
  "martie",
  "aprilie",
  "mai",
  "iunie",
  "iulie",
  "august",
  "septembrie",
  "octombrie",
  "noiembrie",
  "decembrie",
];

/** A day as a letter writes it, "20 noiembrie 2026", by Romania's calendar. */
export function letterDate(timestamp: number): string {
  const [year, month, day] = romanianDate(timestamp).split("-").map(Number);
  return `${day} ${months[(month ?? 1) - 1]} ${year}`;
}

/**
 * A count with its noun: "1 articol", "12 articole", "51 de variante".
 * Romanian puts "de" after 20 or more, unless the last two digits are 1–19.
 */
export function countOf(count: number, one: string, many: string): string {
  if (count === 1) {
    return `1 ${one}`;
  }
  const lastTwo = count % 100;
  return count >= 20 && (lastTwo === 0 || lastTwo >= 20)
    ? `${count} de ${many}`
    : `${count} ${many}`;
}

/**
 * Renders the thank-you for the norms a manufacturer sent: what we extracted
 * from them, the printed totals that don't add up if most don't, a request for
 * their written consent unless it's on record, and the claim link for the
 * address they came from.
 */
export function renderThanksEmail(
  vars: TemplateVars,
  sender: Sender,
): { subject: string; body: string } {
  const thanks = vars.thanks;
  const extracted =
    thanks?.articles !== undefined && thanks.variants !== undefined
      ? `Le-am digitizat deja în Devize: ${countOf(thanks.articles, "articol", "articole")} și ${countOf(thanks.variants, "variantă", "variante")}.`
      : "Le digitizăm acum în Devize.";
  const totals = thanks?.totals
    ? totalsNote
        .replace("{diferite}", `${thanks.totals.differing}`)
        .replace(
          "{comparate}",
          countOf(thanks.totals.compared, "variantă", "variante"),
        )
    : "";
  const body = thanksBodyTemplate
    .replace("{Stadiul normelor}", extracted)
    .replace("{Calculele}", totals)
    .replace("{Acordul}", thanks?.consentRecorded ? "" : askConsent);
  const values = {
    Firma: vars.firm,
    adresa: thanks?.claimEmail,
    "link de revendicare": thanks?.claimUrl,
    "data linkului":
      thanks?.claimExpiresAt === undefined
        ? undefined
        : letterDate(thanks.claimExpiresAt),
    Prenume: sender.firstName,
    Nume: sender.lastName,
    telefon: sender.phone,
    "link politica de confidențialitate": sender.privacyUrl,
  };
  return {
    subject: fill(thanksSubjectTemplate, values),
    body: fill(body, values),
  };
}

export type EmailIssue = {
  code:
    | "empty_subject"
    | "placeholder"
    | "missing_optout"
    | "missing_signature"
    | "banned_phrase"
    | "word_limit"
    | "cedilla"
    | "missing_recipient"
    | "invalid_recipient"
    | "suppressed_recipient"
    | "unverified_recipient"
    | "recipient_other_domain"
    | "claim_link_mismatch"
    | "already_claimed"
    | "missing_controller"
    | "recipient_erased"
    | "ai_written";
  level: "error" | "warning";
  detail?: string;
};

export const wordLimit = 160;

// Never in an outreach email: no claimed partnership, and no deviz software
// named, since their norms belong to the manufacturers and those vendors.
const bannedPhrases = [
  "partener oficial",
  "parteneriat oficial",
  "WinDoc",
  "WinDev",
  "eDevize",
  "Softmagazin",
];

function countWords(text: string) {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/**
 * Checks a draft against the outreach rules. Errors block approval; warnings
 * are shown next to the draft.
 */
export function lintEmail(email: {
  subject: string;
  body: string;
  to?: string;
}): EmailIssue[] {
  const issues: EmailIssue[] = [];
  const text = `${email.subject}\n${email.body}`;
  if (!email.subject.trim()) {
    issues.push({ code: "empty_subject", level: "error" });
  }
  const placeholders = [...new Set(text.match(/\{[^{}]+\}/g) ?? [])];
  if (placeholders.length > 0) {
    issues.push({
      code: "placeholder",
      level: "error",
      detail: placeholders.join(", "),
    });
  }
  if (!/răspunde[țţ]i\s+["„“]?stop/i.test(email.body)) {
    issues.push({ code: "missing_optout", level: "error" });
  }
  if (!email.body.includes("Fondator, Devize")) {
    issues.push({ code: "missing_signature", level: "error" });
  }
  for (const phrase of bannedPhrases) {
    if (text.toLowerCase().includes(phrase.toLowerCase())) {
      issues.push({ code: "banned_phrase", level: "error", detail: phrase });
    }
  }
  // The limit leaves out the closing note about the address and opting out.
  const paragraphs = email.body.trim().split(/\n\s*\n/);
  const last = paragraphs[paragraphs.length - 1] ?? "";
  const main = /stop/i.test(last) ? paragraphs.slice(0, -1) : paragraphs;
  const words = countWords(main.join("\n"));
  if (words > wordLimit) {
    issues.push({ code: "word_limit", level: "warning", detail: `${words}` });
  }
  if (/[şţŞŢ]/.test(text)) {
    issues.push({ code: "cedilla", level: "warning" });
  }
  if (!email.to?.trim()) {
    issues.push({ code: "missing_recipient", level: "warning" });
  } else if (!isEmail(email.to)) {
    issues.push({
      code: "invalid_recipient",
      level: "error",
      detail: email.to,
    });
  }
  return issues;
}

export function hasBlockingIssue(issues: { level: string }[]) {
  return issues.some((issue) => issue.level === "error");
}
