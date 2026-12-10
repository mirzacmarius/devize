import { useCallback } from "react";
import { appErrorOf } from "@/lib/errors";
import { useScopedI18n } from "@/locales/client";
import type { Dictionary } from "@/locales/types";

type ErrorKey = keyof Dictionary["errors"];

const codeKeys: Record<string, ErrorKey> = {
  unauthenticated: "unauthenticated",
  forbidden: "forbidden",
  not_found: "notFound",
  invalid: "invalid",
  locked: "locked",
  in_use: "inUse",
  rate_limited: "rateLimited",
};

// The details people can act on; any other detail falls back to its code.
const detailKeys: Record<string, Record<string, ErrorKey>> = {
  invalid: {
    cui: "invalidCui",
    name: "invalidName",
    title: "invalidTitle",
    unit: "invalidUnit",
    price: "invalidPrice",
    unitPrice: "invalidPrice",
    referencePrice: "invalidPrice",
    quantity: "invalidQuantity",
    code: "invalidCode",
    date: "invalidDate",
    length: "invalidLength",
    resources: "invalidResources",
    resourceId: "invalidResourceRate",
    email: "invalidEmail",
    logo: "invalidLogo",
    avatar: "invalidAvatar",
    organizations: "invalidOrganizations",
    invitations: "invalidInvitations",
    domain: "invalidDomain",
    domains: "invalidDomains",
    message: "invalidMessage",
    claims: "invalidClaims",
    removals: "invalidClaims",
    organizationId: "invalidOrganizationId",
    website: "invalidWebsite",
    phone: "invalidPhone",
    waste: "invalidLayout",
    labor: "invalidLayout",
    method: "invalidMethod",
    layout: "invalidMethod",
    sizes: "invalidSizes",
    parts: "invalidParts",
    contexts: "invalidContexts",
    unpublished: "invalidUnpublished",
    systems: "invalidSystems",
    rows: "invalidRows",
    room: "invalidRoom",
    rooms: "invalidRooms",
    measure: "invalidMeasure",
    takeoffs: "invalidTakeoffs",
    paymentSchedule: "invalidPaymentSchedule",
    evidence: "invalidEvidence",
    target: "invalidTarget",
    templateName: "invalidTemplateName",
    templateSize: "invalidTemplateSize",
    templateItems: "invalidTemplateItems",
    templates: "invalidTemplates",
    starterValues: "invalidStarterValues",
    period: "invalidPeriod",
    percent: "invalidPercent",
    amount: "invalidAmount",
    attachment: "invalidAttachment",
    people: "invalidPeople",
    objections: "invalidObjections",
    decision: "invalidDecision",
    warrantyMonths: "invalidWarrantyMonths",
    copies: "invalidCopies",
    releases: "invalidReleases",
    lineItems: "invalidLineItems",
    iban: "invalidIban",
    series: "invalidSeries",
    nextNumber: "invalidNextNumber",
    checks: "invalidChecks",
    issueDate: "invalidIssueDate",
    advancePercent: "invalidAdvancePercent",
    cnp: "invalidCnp",
    paymentTermDays: "invalidPaymentTermDays",
    shareCapital: "invalidShareCapital",
    retention: "invalidRetention",
    paymentAmount: "invalidPaymentAmount",
    payments: "invalidPayments",
    lines: "invalidLines",
    description: "invalidDescription",
    vatRate: "invalidVatRate",
    city: "invalidLength",
    postalCode: "invalidLength",
    address: "invalidLength",
    terms: "invalidTerms",
    efacturaConnection: "invalidEfacturaConnection",
    efacturaEnvironment: "invalidEfacturaEnvironment",
    origin: "invalidOrigin",
  },
  not_found: {
    invitation: "notFoundInvitation",
    claimLink: "notFoundClaimLink",
    workStatements: "notFoundStatement",
    workStatementRows: "notFoundStatement",
    guarantee: "notFoundGuarantee",
    release: "notFoundRelease",
    baseCatalog: "notFoundBaseCatalog",
    efacturaConnection: "invalidEfacturaConnection",
  },
  forbidden: {
    domain: "forbiddenDomain",
    email: "forbiddenEmail",
  },
  in_use: {
    code: "inUseCode",
    manufacturer: "inUseManufacturer",
    claim: "inUseClaim",
    removal: "inUseRemoval",
    domain: "inUseDomain",
    estimates: "inUseEstimates",
    last_owner: "inUseLastOwner",
    member: "inUseMember",
    sections: "inUseSections",
    lineItems: "inUseSections",
    invoices: "inUseInvoices",
    firmInvoices: "inUseFirmInvoices",
    series: "inUseSeries",
    statement: "inUseStatement",
    templateName: "inUseTemplateName",
    templateNameTaken: "inUseTemplateNameTaken",
  },
  locked: {
    estimate: "lockedEstimate",
    offer: "lockedOffer",
    published: "lockedNorm",
    review: "lockedNorm",
    superseded: "lockedNorm",
    archived: "lockedNorm",
    accepted: "lockedAccepted",
    statement: "lockedStatement",
    statements: "lockedStatements",
    reception: "lockedReception",
    invoice: "lockedInvoice",
    storno: "lockedStorno",
    unapproved: "lockedUnapproved",
    efacturaConnection: "lockedEfacturaConnection",
  },
  rate_limited: {
    efactura: "rateLimitedEfactura",
  },
};

/** Turns an error from a Convex function into a sentence for a toast. */
export function useErrorMessage() {
  const t = useScopedI18n("errors");
  return useCallback(
    (error: unknown) => {
      const appError = appErrorOf(error);
      if (!appError) {
        return t("unknown");
      }
      if (appError.detail?.startsWith("markups.")) {
        return t("invalidMarkup");
      }
      if (appError.detail?.startsWith("resource.")) {
        return t("invalidResources");
      }
      const key =
        (appError.detail && detailKeys[appError.code]?.[appError.detail]) ||
        codeKeys[appError.code];
      return key ? t(key) : t("unknown");
    },
    [t],
  );
}
