import { v } from "convex/values";

// Where a firm sends its invoices: ANAF's real e-Factura system, ANAF's test
// system (same sign-in, invoices that count for nothing), or the simulator a
// deployment without an ANAF application can run to try the whole way
// (simulator.ts).
export const efacturaEnvironment = v.union(
  v.literal("prod"),
  v.literal("test"),
  v.literal("simulator"),
);

// How a firm's connection stands: its tokens work; ANAF refused them, so the
// certificate's holder has to connect again; or the certificate has no rights
// in SPV over the firm's CUI.
export const connectionStatus = v.union(
  v.literal("active"),
  v.literal("expired"),
  v.literal("no_access"),
);

// One sending of an invoice to ANAF: waiting its turn, being uploaded,
// uploaded and waiting for ANAF's check, accepted (ANAF signed it), rejected
// (ANAF listed errors), or given up on (the upload never got through).
export const uploadStatus = v.union(
  v.literal("queued"),
  v.literal("uploading"),
  v.literal("processing"),
  v.literal("accepted"),
  v.literal("rejected"),
  v.literal("failed"),
);

// How the sending came about: from the invoice's page or the list, or found
// in SPV when Devize looked there for invoices uploaded by hand.
export const uploadSource = v.union(v.literal("devize"), v.literal("spv"));

// Why a sending stopped or waits when ANAF gave no words for it: the firm
// isn't connected, its tokens were refused, the certificate has no rights
// over the CUI, the connection moved to another environment, ANAF was out
// of reach, ANAF hadn't finished checking after a week, a daily limit was
// reached, or the firm has no CUI.
export const uploadReason = v.union(
  v.literal("not_connected"),
  v.literal("expired"),
  v.literal("no_access"),
  v.literal("environment"),
  v.literal("unavailable"),
  v.literal("timeout"),
  v.literal("limit"),
  v.literal("cui"),
);
