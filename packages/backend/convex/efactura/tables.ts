import { defineTable } from "convex/server";
import { v } from "convex/values";
import {
  connectionStatus,
  efacturaEnvironment,
  uploadReason,
  uploadSource,
  uploadStatus,
} from "./validators";

export const efacturaTables = {
  // A firm's connection to ANAF's SPV: the OAuth tokens ANAF gave when a
  // member authorized Devize with their qualified certificate. One per firm.
  // The tokens are encrypted (crypto.ts) and never leave the server.
  efacturaConnections: defineTable({
    organizationId: v.id("organizations"),
    environment: efacturaEnvironment,
    // The member whose certificate authorized Devize: the tokens act with
    // that certificate's rights, so they go when the member leaves the firm.
    connectedBy: v.id("users"),
    connectedAt: v.number(),
    // The app page ANAF sent the member back to; renewals name it again.
    redirectUri: v.string(),
    accessToken: v.string(),
    refreshToken: v.string(),
    accessExpiresAt: v.number(),
    refreshExpiresAt: v.number(),
    refreshedAt: v.optional(v.number()),
    status: connectionStatus,
    // ANAF's last word when it refused the tokens or the firm's CUI.
    problem: v.optional(v.string()),
    // When Devize last asked SPV about the firm's CUI with these tokens.
    checkedAt: v.optional(v.number()),
    // A refresh under way until then, so two never spend one refresh token.
    refreshingUntil: v.optional(v.number()),
    // When Devize last looked in SPV for invoices uploaded by hand.
    syncedAt: v.optional(v.number()),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_connectedBy", ["connectedBy"])
    .index("by_status_and_accessExpiresAt", ["status", "accessExpiresAt"]),

  // A connection being made: the `state` sent to ANAF's sign-in, which must
  // come back to the member who started it, within minutes, once.
  efacturaAuthRequests: defineTable({
    state: v.string(),
    organizationId: v.id("organizations"),
    userId: v.id("users"),
    environment: efacturaEnvironment,
    // The address ANAF sends the member back to, registered with ANAF.
    redirectUri: v.string(),
    // The app's billing settings, on the address the member started from.
    returnTo: v.string(),
    expiresAt: v.number(),
  })
    .index("by_state", ["state"])
    .index("by_expiresAt", ["expiresAt"]),

  // Each sending of an invoice to ANAF, newest last: what ANAF answered and
  // when Devize asks again. The invoice's `efactura` field mirrors the latest.
  efacturaUploads: defineTable({
    organizationId: v.id("organizations"),
    invoiceId: v.id("invoices"),
    environment: efacturaEnvironment,
    source: uploadSource,
    status: uploadStatus,
    // ANAF's index_incarcare, and id_descarcare once it has checked the XML.
    uploadIndex: v.optional(v.string()),
    downloadId: v.optional(v.string()),
    // Tries to upload, and questions about the upload's state so far.
    attempts: v.number(),
    checks: v.number(),
    // When the next try or question is due; none once the sending ended.
    nextRunAt: v.optional(v.number()),
    // ANAF's own words when it refused the invoice or the upload.
    errors: v.optional(v.array(v.string())),
    // Why Devize stopped or waits, when ANAF didn't say (validators.ts).
    reason: v.optional(uploadReason),
    // Tries to download ANAF's answer, which it allows a few times a day.
    downloads: v.optional(v.number()),
    // The .zip ANAF returns: the invoice with ANAF's signature, or its errors.
    responseStorageId: v.optional(v.id("_storage")),
    // The SHA-256 of the XML sent, to show what ANAF got.
    xmlSha256: v.optional(v.string()),
    requestedBy: v.optional(v.id("users")),
    uploadedAt: v.optional(v.number()),
    finishedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_invoiceId", ["invoiceId"])
    .index("by_organizationId_and_uploadIndex", [
      "organizationId",
      "uploadIndex",
    ])
    .index("by_status_and_nextRunAt", ["status", "nextRunAt"])
    // Whether a fresh file is ANAF's answer (accounts/uploads.ts).
    .index("by_responseStorageId", ["responseStorageId"]),

  // The simulator's memory of what was uploaded to it (simulator.ts). Only a
  // deployment with ANAF_SIMULATOR=on writes here; rows go after a week.
  efacturaSimulatorUploads: defineTable({
    uploadIndex: v.string(),
    cif: v.string(),
    xml: v.string(),
    verdict: v.union(v.literal("ok"), v.literal("nok")),
    errors: v.array(v.string()),
    // ANAF takes a while: the state reads "in prelucrare" until then.
    readyAt: v.number(),
  })
    .index("by_uploadIndex", ["uploadIndex"])
    .index("by_cif", ["cif"])
    .index("by_readyAt", ["readyAt"]),
};
