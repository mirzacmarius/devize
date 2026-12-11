import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getController, namesController, privacyPageUrl } from "../privacy";
import { presentationFor } from "../producerAgent/presentations";
import { createClaimLink } from "../producers/claimLinks";
import { isSuppressed } from "./admin";
import {
  type DossierVars,
  type EmailIssue,
  type EmailVariant,
  lintEmail,
  renderInitialEmail,
  renderOutreachEmail,
  renderThanksEmail,
  type Sender,
  type TemplateVars,
} from "./lib/emailTemplate";
import { printedTotals, totalsMostlyDiffer } from "./lib/norms";
import {
  emailDomain,
  isEmail,
  normalizeEmail,
  onCompanyDomain,
} from "./lib/text";

/**
 * The signature, and the privacy page the emails link to: Devize's own,
 * unless the settings name another.
 */
export async function getSender(ctx: QueryCtx): Promise<Sender> {
  const settings = await ctx.db.query("outreachSettings").first();
  return {
    firstName: settings?.firstName,
    lastName: settings?.lastName,
    phone: settings?.phone,
    privacyUrl: settings?.privacyUrl ?? privacyPageUrl() ?? undefined,
  };
}

/**
 * The outreach rules, the suppression list, and what research knows about
 * the recipient: whether the address was read on a page (or added by a
 * person) and whether it is on the manufacturer's own domain. A thank-you
 * goes to whoever sent the norms, so only its claim link is checked against
 * the recipient. Devize's privacy page, which the emails link to, must name
 * its controller first.
 */
export async function checkEmail(
  ctx: QueryCtx,
  manufacturerId: Id<"manufacturers">,
  email: {
    subject: string;
    body: string;
    to?: string;
    step?: Doc<"outreachMessages">["step"];
    vars?: TemplateVars;
  },
): Promise<EmailIssue[]> {
  const issues = lintEmail(email);
  if (email.step === "reply") {
    issues.push({ code: "ai_written", level: "warning" });
  }
  const privacyPage = privacyPageUrl();
  if (
    privacyPage &&
    email.body.includes(privacyPage) &&
    !namesController(await getController(ctx))
  ) {
    issues.push({ code: "missing_controller", level: "error" });
  }
  const to =
    email.to && isEmail(email.to) ? normalizeEmail(email.to) : undefined;
  const manufacturer = await ctx.db.get("manufacturers", manufacturerId);
  // A claim link works only for the address it was made for, so it must go
  // to that address, and only while the profile is unclaimed.
  const claimEmail =
    email.step === "thanks"
      ? email.vars?.thanks?.claimEmail
      : email.step === "reply"
        ? email.vars?.claim?.email
        : undefined;
  if (email.step === "thanks" || claimEmail) {
    if (claimEmail && claimEmail !== to) {
      issues.push({
        code: "claim_link_mismatch",
        level: "error",
        detail: claimEmail,
      });
    }
    if (manufacturer?.claimStatus === "claimed") {
      issues.push({ code: "already_claimed", level: "error" });
    }
  }
  if (!to) {
    return issues;
  }
  if (await isSuppressed(ctx, to)) {
    issues.push({ code: "suppressed_recipient", level: "error", detail: to });
  }
  if (email.step !== "thanks") {
    const contacts = await ctx.db
      .query("manufacturerContacts")
      .withIndex("by_manufacturerId", (q) =>
        q.eq("manufacturerId", manufacturerId),
      )
      .take(50);
    const contact = contacts.find((candidate) => candidate.email === to);
    if (!contact || (!contact.sourceVerified && contact.origin !== "manual")) {
      issues.push({ code: "unverified_recipient", level: "warning" });
    }
  }
  if (manufacturer?.website && !onCompanyDomain(to, manufacturer.website)) {
    issues.push({
      code: "recipient_other_domain",
      level: "warning",
      detail: emailDomain(to),
    });
  }
  return issues;
}

const kindOrder = { department: 0, generic: 1, person: 2, form: 3 } as const;

/**
 * Who the first email goes to: the address research recommended, else a
 * department address (tehnic@, marketing@), a generic one (office@), a named
 * person's, and last the contact form. Addresses on the suppression list are
 * never chosen.
 */
async function chooseRecipient(
  ctx: QueryCtx,
  contacts: Doc<"manufacturerContacts">[],
  recommended: string | undefined,
) {
  const candidates: Doc<"manufacturerContacts">[] = [];
  for (const contact of contacts) {
    if (contact.email && (await isSuppressed(ctx, contact.email))) {
      continue;
    }
    if (contact.email || contact.kind === "form") {
      candidates.push(contact);
    }
  }
  candidates.sort(
    (a, b) =>
      Number(b.email === recommended) - Number(a.email === recommended) ||
      Number(b.sourceVerified) - Number(a.sourceVerified) ||
      kindOrder[a.kind] - kindOrder[b.kind],
  );
  return candidates[0];
}

export function emailVariantFor(
  manufacturer: Doc<"manufacturers">,
): EmailVariant {
  return manufacturer.existingNorms.length > 0 ||
    manufacturer.normsStatus === "existing" ||
    manufacturer.wave === 1
    ? "A"
    : "B";
}

/**
 * What the agent's dossier on the manufacturer adds to its emails (ADR 0062):
 * the demand counted for its last priority and the product of its sample
 * norm, if one is ready.
 */
export async function dossierVarsFor(
  ctx: QueryCtx,
  manufacturerId: Id<"manufacturers">,
): Promise<DossierVars | undefined> {
  const [score, dossier] = await Promise.all([
    ctx.db
      .query("agentScores")
      .withIndex("by_manufacturerId", (q) =>
        q.eq("manufacturerId", manufacturerId),
      )
      .first(),
    ctx.db
      .query("agentDossiers")
      .withIndex("by_manufacturerId", (q) =>
        q.eq("manufacturerId", manufacturerId),
      )
      .first(),
  ]);
  const firms = score?.demand.resourceFirms ?? 0;
  const searchers = score?.demand.searchFirms ?? 0;
  const sample =
    dossier?.status === "ready" ? dossier.norm?.product.name.trim() : undefined;
  if (!firms && !searchers && !sample) {
    return undefined;
  }
  return {
    ...(firms ? { firms } : {}),
    ...(searchers ? { searchers } : {}),
    ...(sample ? { sample } : {}),
  };
}

async function templateVarsFor(
  ctx: QueryCtx,
  manufacturer: Doc<"manufacturers">,
  recommended: string | undefined,
): Promise<{ vars: TemplateVars; to?: string }> {
  const contacts = await ctx.db
    .query("manufacturerContacts")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .take(50);
  const recipient = await chooseRecipient(ctx, contacts, recommended);
  const dossier = await dossierVarsFor(ctx, manufacturer._id);
  return {
    to: recipient?.email,
    vars: {
      firm: manufacturer.displayName ?? manufacturer.name,
      personalization: manufacturer.personalization?.sentence,
      mainProducts: manufacturer.mainProductsPhrase,
      address: recipient?.email,
      addressSourceUrl: recipient?.email
        ? recipient.sourceUrl
        : (recipient?.url ?? recipient?.sourceUrl),
      ...(dossier ? { dossier } : {}),
    },
  };
}

/**
 * Drafts the first email from what research found. A draft nobody edited is
 * rendered again; one a person edited, approved or sent is left alone.
 */
export async function draftInitialEmail(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  recommended?: string,
): Promise<Id<"outreachMessages"> | null> {
  const latest = await ctx.db
    .query("outreachMessages")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .order("desc")
    .first();
  if (
    latest &&
    latest.step === "initial" &&
    (latest.edited || latest.status === "approved" || latest.status === "sent")
  ) {
    return null;
  }
  const variant = emailVariantFor(manufacturer);
  const { vars, to } = await templateVarsFor(ctx, manufacturer, recommended);
  const email = renderInitialEmail(variant, vars, await getSender(ctx));
  const open =
    latest && latest.step === "initial" && latest.status === "draft"
      ? latest
      : undefined;
  const now = Date.now();
  const fields = {
    variant,
    vars,
    to,
    ...email,
    issues: await checkEmail(ctx, manufacturer._id, { ...email, to }),
    edited: false,
    updatedAt: now,
    ...(open && open.to === to ? {} : { toSetAt: now }),
  };
  if (open) {
    await ctx.db.patch("outreachMessages", open._id, fields);
    return open._id;
  }
  return await ctx.db.insert("outreachMessages", {
    manufacturerId: manufacturer._id,
    step: "initial",
    status: "draft",
    ...fields,
  });
}

/**
 * What the thank-you to `email` is rendered from: a claim link for that
 * address (the one already out while it has two weeks left), and the latest
 * document extracted from the norms, with how its printed totals compare.
 */
async function thanksVarsFor(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  email: string,
  adminId: Id<"users">,
): Promise<TemplateVars> {
  const link = await createClaimLink(ctx, {
    manufacturerId: manufacturer._id,
    email,
    createdBy: adminId,
  });
  const normImports = await ctx.db
    .query("normImports")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .order("desc")
    .take(20);
  const extracted = normImports.find(
    (normImport) => normImport.status === "review",
  );
  const norms = extracted
    ? await ctx.db
        .query("importedNorms")
        .withIndex("by_normImportId_and_baseCode", (q) =>
          q.eq("normImportId", extracted._id),
        )
        .take(2000)
    : [];
  const totals = printedTotals(
    norms.filter((norm) => norm.status !== "rejected"),
    extracted?.laborRate,
  );
  return {
    firm: manufacturer.displayName ?? manufacturer.name,
    address: email,
    thanks: {
      claimEmail: email,
      claimUrl: link.url ?? undefined,
      claimExpiresAt: link.expiresAt,
      articles: extracted?.articles.length,
      variants: extracted?.articles.reduce(
        (sum, article) => sum + article.variantCodes.length,
        0,
      ),
      ...(totalsMostlyDiffer(totals) ? { totals } : {}),
      consentRecorded: extracted?.consent !== undefined,
    },
  };
}

/** Whether the person at `email` may get a claim link to the profile. */
async function canGetClaimLink(
  ctx: QueryCtx,
  manufacturer: Doc<"manufacturers">,
  email: string,
) {
  return (
    isEmail(email) &&
    manufacturer.status !== "excluded" &&
    manufacturer.claimStatus !== "claimed" &&
    !(await isSuppressed(ctx, email))
  );
}

/**
 * Drafts the thank-you to the person who sent the manufacturer's norms, with
 * a claim link for their address. An open thank-you is rendered again for
 * this address. Nobody on the suppression list gets a link, and a profile
 * already claimed needs none.
 */
export async function draftThanksEmail(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  to: string,
  adminId: Id<"users">,
): Promise<Id<"outreachMessages">> {
  const email = normalizeEmail(to);
  if (!isEmail(email)) {
    throw new ConvexError({ code: "invalid" });
  }
  if (manufacturer.claimStatus === "claimed") {
    throw new ConvexError({ code: "already_claimed" });
  }
  if (!(await canGetClaimLink(ctx, manufacturer, email))) {
    throw new ConvexError({ code: "suppressed" });
  }
  const vars = await thanksVarsFor(ctx, manufacturer, email, adminId);
  const rendered = renderThanksEmail(vars, await getSender(ctx));
  const fields = {
    to: email,
    vars,
    ...rendered,
    issues: await checkEmail(ctx, manufacturer._id, {
      ...rendered,
      to: email,
      step: "thanks",
      vars,
    }),
    status: "draft" as const,
    edited: false,
    approvedBy: undefined,
    approvedAt: undefined,
    updatedAt: Date.now(),
  };
  const messages = await ctx.db
    .query("outreachMessages")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .order("desc")
    .take(50);
  const open = messages.find(
    (message) =>
      message.step === "thanks" &&
      (message.status === "draft" || message.status === "approved"),
  );
  if (open) {
    await ctx.db.patch("outreachMessages", open._id, {
      ...fields,
      ...(open.to === email ? {} : { toSetAt: fields.updatedAt }),
    });
    return open._id;
  }
  return await ctx.db.insert("outreachMessages", {
    manufacturerId: manufacturer._id,
    step: "thanks",
    ...fields,
    toSetAt: fields.updatedAt,
  });
}

/**
 * Points a first email or follow-up nobody edited at the next contact, after
 * its recipient's address was erased (ADR 0043), and renders it again. It
 * goes back to draft, since the new recipient wasn't approved.
 */
export async function redirectDraft(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  message: Doc<"outreachMessages">,
) {
  const fresh = await templateVarsFor(ctx, manufacturer, undefined);
  const { to } = fresh;
  const vars: TemplateVars = {
    ...fresh.vars,
    followup: message.vars.followup,
  };
  const email = renderOutreachEmail(
    message.step === "thanks" ? "initial" : message.step,
    message.variant ?? emailVariantFor(manufacturer),
    vars,
    await getSender(ctx),
  );
  const now = Date.now();
  await ctx.db.patch("outreachMessages", message._id, {
    ...email,
    vars,
    to,
    toSetAt: now,
    issues: await checkEmail(ctx, manufacturer._id, {
      ...email,
      to,
      step: message.step,
      vars,
    }),
    status: "draft",
    approvedBy: undefined,
    approvedAt: undefined,
    updatedAt: now,
  });
}

/**
 * Renders a draft again from its saved values and the current signature. A
 * thank-you also gets a claim link for its recipient as it now stands, from
 * `adminId`; without one it keeps the link it has.
 */
export async function rerenderDraft(
  ctx: MutationCtx,
  message: Doc<"outreachMessages">,
  adminId?: Id<"users">,
) {
  const sender = await getSender(ctx);
  let vars = message.vars;
  let email: { subject: string; body: string };
  if (message.step === "thanks") {
    const manufacturer = await ctx.db.get(
      "manufacturers",
      message.manufacturerId,
    );
    const to = message.to ? normalizeEmail(message.to) : undefined;
    if (
      adminId &&
      manufacturer &&
      to &&
      (await canGetClaimLink(ctx, manufacturer, to))
    ) {
      vars = await thanksVarsFor(ctx, manufacturer, to, adminId);
    }
    email = renderThanksEmail(vars, sender);
  } else {
    email = renderOutreachEmail(
      message.step,
      message.variant ?? "A",
      { ...vars, address: message.to ?? vars.address },
      sender,
    );
  }
  await ctx.db.patch("outreachMessages", message._id, {
    ...email,
    vars,
    issues: await checkEmail(ctx, message.manufacturerId, {
      ...email,
      to: message.to,
      step: message.step,
      vars,
    }),
    edited: false,
    updatedAt: Date.now(),
  });
}

/**
 * Drafts a follow-up to the first email `first`, to the same recipient and in
 * its thread, with the dossier as it stands now (ADR 0062). Like every email,
 * it waits for a super admin's approval.
 */
export async function draftFollowup(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  step: "followup_1" | "followup_2",
  first: Doc<"outreachMessages">,
): Promise<Id<"outreachMessages">> {
  const dossier = await dossierVarsFor(ctx, manufacturer._id);
  const vars: TemplateVars = {
    ...first.vars,
    dossier,
    followup: {
      firstSentAt: first.sentAt ?? first._creationTime,
      subject: first.subject,
    },
  };
  const variant = first.variant ?? emailVariantFor(manufacturer);
  const email = renderOutreachEmail(step, variant, vars, await getSender(ctx));
  const now = Date.now();
  return await ctx.db.insert("outreachMessages", {
    manufacturerId: manufacturer._id,
    step,
    variant,
    status: "draft",
    to: first.to,
    vars,
    ...email,
    issues: await checkEmail(ctx, manufacturer._id, {
      ...email,
      to: first.to,
      step,
      vars,
    }),
    edited: false,
    updatedAt: now,
    toSetAt: now,
  });
}

/**
 * Drafts the answer Claude wrote to a firm's reply, to the address the reply
 * came from, in the thread of the first email when there is one. An answer
 * still open for the firm is replaced. With `present`, it links to the page
 * presenting Devize to the firm, and with `present.claim`, to claiming its
 * profile from that address, if it may (ADR 0058).
 */
export async function draftAnswer(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  fields: {
    to?: string;
    answer: string;
    present?: { createdBy: Id<"users">; claim: boolean };
  },
): Promise<Id<"outreachMessages">> {
  const messages = await ctx.db
    .query("outreachMessages")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturer._id),
    )
    .order("desc")
    .take(50);
  const first = messages.find(
    (message) => message.step === "initial" && message.status === "sent",
  );
  const to =
    fields.to && isEmail(fields.to) ? normalizeEmail(fields.to) : first?.to;
  const links = fields.present
    ? await presentationLinks(ctx, manufacturer, to, fields.present)
    : {};
  const vars: TemplateVars = {
    firm: manufacturer.displayName ?? manufacturer.name,
    address: to,
    answer: fields.answer,
    ...links,
    ...(first
      ? {
          followup: {
            firstSentAt: first.sentAt ?? first._creationTime,
            subject: first.subject,
          },
        }
      : {}),
  };
  const email = renderOutreachEmail("reply", "A", vars, await getSender(ctx));
  const now = Date.now();
  const draft = {
    to,
    vars,
    ...email,
    issues: await checkEmail(ctx, manufacturer._id, {
      ...email,
      to,
      step: "reply",
      vars,
    }),
    status: "draft" as const,
    edited: false,
    approvedBy: undefined,
    approvedAt: undefined,
    updatedAt: now,
    toSetAt: now,
  };
  const open = messages.find(
    (message) =>
      message.step === "reply" &&
      (message.status === "draft" || message.status === "approved"),
  );
  if (open) {
    await ctx.db.patch("outreachMessages", open._id, draft);
    return open._id;
  }
  return await ctx.db.insert("outreachMessages", {
    manufacturerId: manufacturer._id,
    step: "reply",
    ...draft,
  });
}

/**
 * The links an answer to an interested firm carries: its presentation, and a
 * claim link for the address the answer goes to, when that address may get
 * one.
 */
async function presentationLinks(
  ctx: MutationCtx,
  manufacturer: Doc<"manufacturers">,
  to: string | undefined,
  present: { createdBy: Id<"users">; claim: boolean },
): Promise<Pick<TemplateVars, "presentation" | "claim">> {
  const presentation = await presentationFor(
    ctx,
    manufacturer._id,
    present.createdBy,
  );
  const vars: Pick<TemplateVars, "presentation" | "claim"> = {
    presentation: presentation.url ? { url: presentation.url } : {},
  };
  if (present.claim && to && (await canGetClaimLink(ctx, manufacturer, to))) {
    const link = await createClaimLink(ctx, {
      manufacturerId: manufacturer._id,
      email: to,
      createdBy: present.createdBy,
    });
    vars.claim = {
      email: to,
      ...(link.url ? { url: link.url } : {}),
      expiresAt: link.expiresAt,
    };
  }
  return vars;
}

/**
 * Renders again the drafts nobody edited, the first email and its
 * follow-ups, with the manufacturer's dossier as it now stands: once its
 * sample norm is ready, the email can say so.
 */
export async function refreshDossierDrafts(
  ctx: MutationCtx,
  manufacturerId: Id<"manufacturers">,
) {
  const dossier = await dossierVarsFor(ctx, manufacturerId);
  const messages = await ctx.db
    .query("outreachMessages")
    .withIndex("by_manufacturerId", (q) =>
      q.eq("manufacturerId", manufacturerId),
    )
    .order("desc")
    .take(50);
  for (const message of messages) {
    if (
      message.status === "draft" &&
      !message.edited &&
      (message.step === "initial" ||
        message.step === "followup_1" ||
        message.step === "followup_2")
    ) {
      await rerenderDraft(ctx, {
        ...message,
        vars: { ...message.vars, dossier },
      });
    }
  }
}
