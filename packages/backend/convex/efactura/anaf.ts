import { strFromU8, unzipSync } from "fflate";
import { clientFor, type Environment, endpoints } from "./config";

// Talking to ANAF: its OAuth server (logincert.anaf.ro) and the e-Factura
// API (api.anaf.ro/{prod|test}/FCTEL/rest). Every call comes back as one of a
// few outcomes the sending can act on, never as a thrown error: an answer, a
// refused token, a daily limit reached, ANAF out of reach, or an error to
// show. ANAF answers uploads and states in XML and lists in JSON; neither
// has a parser in Convex's runtime, and the few attributes read here are
// read by name.

const TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 60_000;
const MAX_ERRORS = 50;
const MAX_ERROR_LENGTH = 1000;
// When ANAF's answer doesn't say how long its tokens last.
const ACCESS_DAYS = 90;
const REFRESH_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

export type Outcome<T> =
  | { kind: "ok"; value: T }
  // ANAF refused the token: refresh it, or connect again.
  | { kind: "unauthorized"; message: string }
  // The certificate has no rights in SPV over this CUI or upload.
  | { kind: "no_access"; message: string }
  // A daily limit is reached: try again tomorrow.
  | { kind: "limit"; message: string }
  // ANAF didn't answer, or answered that it can't now. `reached` says the
  // request may have got there, as when the answer was lost on the way.
  | { kind: "unavailable"; message: string; reached: boolean }
  // ANAF answered with an error that asking again won't change.
  | { kind: "error"; message: string; errors: string[] };

export type Tokens = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  refreshExpiresAt: number;
};

/** XML's five entities, and numeric ones, as text. */
export function decodeXml(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** An attribute's value in an XML answer, by its name, wherever it is. */
export function xmlAttribute(xml: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(xml);
  return match?.[1] === undefined ? undefined : decodeXml(match[1]);
}

/** Every errorMessage="…" in an XML answer. */
export function xmlErrors(xml: string): string[] {
  return [...xml.matchAll(/\berrorMessage\s*=\s*"([^"]*)"/g)]
    .map((match) => decodeXml(match[1] ?? "").trim())
    .filter(Boolean)
    .map((message) => message.slice(0, MAX_ERROR_LENGTH))
    .slice(0, MAX_ERRORS);
}

/** "S-au facut deja 1000 descarcari … in cursul zilei": a daily limit. */
export function isLimit(message: string): boolean {
  return /S-au f[aă]cut deja \d+/i.test(message);
}

/** ANAF saying the certificate has no rights over the CUI or the upload. */
export function isNoAccess(message: string): boolean {
  return /\bdrept(ul)?\b/i.test(message) && !/de drept privat/i.test(message);
}

/** An error message as it is, sorted into what the sending does with it. */
function classify(
  message: string,
  errors: string[] = [message],
): Outcome<never> {
  if (isLimit(message)) {
    return { kind: "limit", message };
  }
  if (isNoAccess(message)) {
    return { kind: "no_access", message };
  }
  return { kind: "error", message, errors };
}

/** The seconds a JWT says it lasts until, as a time, if it is one. */
export function jwtExpiry(token: string): number | undefined {
  const payload = token.split(".")[1];
  if (!payload) {
    return undefined;
  }
  try {
    const json = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { exp?: unknown };
    return typeof json.exp === "number" ? json.exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

/** ANAF's token answer as Devize keeps it, with when each token runs out. */
export function readTokens(body: unknown, now: number): Tokens | null {
  if (!body || typeof body !== "object") {
    return null;
  }
  const fields = body as Record<string, unknown>;
  const accessToken = fields.access_token;
  const refreshToken = fields.refresh_token;
  if (typeof accessToken !== "string" || typeof refreshToken !== "string") {
    return null;
  }
  const expiresIn = Number(fields.expires_in);
  return {
    accessToken,
    refreshToken,
    accessExpiresAt:
      Number.isFinite(expiresIn) && expiresIn > 0
        ? now + expiresIn * 1000
        : (jwtExpiry(accessToken) ?? now + ACCESS_DAYS * DAY_MS),
    refreshExpiresAt: jwtExpiry(refreshToken) ?? now + REFRESH_DAYS * DAY_MS,
  };
}

/** A request to ANAF that answers with what came back, or why nothing did. */
async function call(
  url: string,
  init: RequestInit,
  timeoutMs = TIMEOUT_MS,
): Promise<Answer | Outcome<never>> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    // A timeout may come after ANAF got the request; a refused connection
    // never reached it, but fetch doesn't say which, so both count as maybe.
    return {
      kind: "unavailable",
      message: error instanceof Error ? error.message : String(error),
      reached: true,
    };
  }
  const bytes = new Uint8Array(
    await response.arrayBuffer().catch(() => new ArrayBuffer(0)),
  );
  const text = new TextDecoder().decode(bytes);
  if (response.status === 401 || response.status === 403) {
    return {
      kind: "unauthorized",
      message: `${response.status} ${text.slice(0, 200)}`.trim(),
    };
  }
  if (response.status === 429) {
    return { kind: "limit", message: text.slice(0, 500) || "429" };
  }
  if (response.status >= 500) {
    return {
      kind: "unavailable",
      message: `${response.status} ${text.slice(0, 200)}`.trim(),
      reached: true,
    };
  }
  return { response, bytes, text };
}

type Answer = { response: Response; bytes: Uint8Array; text: string };

function isOutcome(value: Answer | Outcome<never>): value is Outcome<never> {
  return "kind" in value;
}

/** A JSON error ANAF sends instead of what was asked: {eroare, titlu}. */
function jsonError(text: string): string | undefined {
  try {
    const body = JSON.parse(text) as { eroare?: unknown };
    return typeof body.eroare === "string" ? body.eroare : undefined;
  } catch {
    return undefined;
  }
}

/** Asks ANAF's OAuth server for tokens: for a code, or with a refresh token. */
async function tokenRequest(
  environment: Environment,
  fields: Record<string, string>,
): Promise<Outcome<Tokens>> {
  const client = clientFor(environment);
  if (!client) {
    return { kind: "error", message: "not_configured", errors: [] };
  }
  const form = new URLSearchParams({ ...fields, token_content_type: "jwt" });
  const withSecret = new URLSearchParams(form);
  withSecret.set("client_id", client.clientId);
  withSecret.set("client_secret", client.clientSecret);
  const url = endpoints(environment).token;
  let result = await call(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: withSecret.toString(),
  });
  // Should ANAF want the application in the header, as RFC 6749 prefers,
  // the code is still unspent: a refused client is checked before it.
  if (isOutcome(result) && result.kind === "unauthorized") {
    result = await call(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${btoa(`${client.clientId}:${client.clientSecret}`)}`,
      },
      body: form.toString(),
    });
  }
  if (isOutcome(result)) {
    return result;
  }
  let body: unknown;
  try {
    body = JSON.parse(result.text);
  } catch {
    body = undefined;
  }
  const tokens = readTokens(body, Date.now());
  if (tokens) {
    return { kind: "ok", value: tokens };
  }
  const error =
    body && typeof body === "object"
      ? ((body as Record<string, unknown>).error_description ??
        (body as Record<string, unknown>).error)
      : undefined;
  const message =
    typeof error === "string" ? error : result.text.slice(0, 300) || "token";
  // A spent or refused grant: only connecting again helps.
  return { kind: "unauthorized", message };
}

/** The tokens for the code ANAF's sign-in sent back. */
export function exchangeCode(
  environment: Environment,
  code: string,
  redirectUri: string,
): Promise<Outcome<Tokens>> {
  return tokenRequest(environment, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
}

/** New tokens for a refresh token; ANAF gives a new refresh token too. */
export function refreshTokens(
  environment: Environment,
  refreshToken: string,
  redirectUri: string,
): Promise<Outcome<Tokens>> {
  return tokenRequest(environment, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    redirect_uri: redirectUri,
  });
}

function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** CUI as ANAF's `cif` takes it: digits, without RO. */
export function cifOf(cui: string): string {
  return cui.replace(/^RO/i, "").replace(/\s+/g, "");
}

/**
 * Uploads an invoice's XML for the seller's CUI; ANAF answers with the index
 * of the upload, or with the errors that kept it out.
 */
export async function upload(
  environment: Environment,
  token: string,
  cif: string,
  xml: string,
): Promise<Outcome<{ uploadIndex: string }>> {
  const query = new URLSearchParams({ standard: "UBL", cif: cifOf(cif) });
  const result = await call(
    `${endpoints(environment).api}/upload?${query}`,
    {
      method: "POST",
      headers: { ...bearer(token), "Content-Type": "text/plain" },
      body: xml,
    },
    UPLOAD_TIMEOUT_MS,
  );
  if (isOutcome(result)) {
    return result;
  }
  return readUpload(result.text);
}

/** ANAF's answer to an upload: <header ExecutionStatus index_incarcare>. */
export function readUpload(text: string): Outcome<{ uploadIndex: string }> {
  const status = xmlAttribute(text, "ExecutionStatus");
  const uploadIndex = xmlAttribute(text, "index_incarcare");
  if (status === "0" && uploadIndex) {
    return { kind: "ok", value: { uploadIndex } };
  }
  const errors = xmlErrors(text);
  const message =
    errors[0] ?? jsonError(text) ?? (text.slice(0, 300) || "upload");
  return classify(message, errors.length > 0 ? errors : [message]);
}

export type MessageState =
  | { state: "processing" }
  | { state: "ok"; downloadId: string }
  | { state: "nok"; downloadId?: string; errors: string[] }
  | { state: "invalid_xml"; errors: string[] };

/** Where an upload stands: still checked, accepted, rejected. */
export async function messageState(
  environment: Environment,
  token: string,
  uploadIndex: string,
): Promise<Outcome<MessageState>> {
  const query = new URLSearchParams({ id_incarcare: uploadIndex });
  const result = await call(
    `${endpoints(environment).api}/stareMesaj?${query}`,
    { headers: bearer(token) },
  );
  if (isOutcome(result)) {
    return result;
  }
  return readState(result.text);
}

/** ANAF's answer about an upload: <header stare id_descarcare>. */
export function readState(text: string): Outcome<MessageState> {
  const state = xmlAttribute(text, "stare")?.trim().toLowerCase();
  const downloadId = xmlAttribute(text, "id_descarcare");
  const errors = xmlErrors(text);
  if (state === "in prelucrare") {
    return { kind: "ok", value: { state: "processing" } };
  }
  if (state === "ok" && downloadId) {
    return { kind: "ok", value: { state: "ok", downloadId } };
  }
  if (state === "nok") {
    return { kind: "ok", value: { state: "nok", downloadId, errors } };
  }
  if (state?.startsWith("xml cu erori")) {
    return {
      kind: "ok",
      value: {
        state: "invalid_xml",
        errors:
          errors.length > 0 ? errors : [xmlAttribute(text, "stare") ?? ""],
      },
    };
  }
  const message =
    errors[0] ?? jsonError(text) ?? (text.slice(0, 300) || "stareMesaj");
  return classify(message, errors.length > 0 ? errors : [message]);
}

/** The .zip ANAF keeps for a checked upload: the invoice signed, or its errors. */
export async function download(
  environment: Environment,
  token: string,
  downloadId: string,
): Promise<Outcome<Uint8Array>> {
  const query = new URLSearchParams({ id: downloadId });
  const result = await call(
    `${endpoints(environment).api}/descarcare?${query}`,
    { headers: bearer(token) },
  );
  if (isOutcome(result)) {
    return result;
  }
  const type = result.response.headers.get("content-type") ?? "";
  if (type.includes("zip") || type.includes("octet-stream")) {
    return { kind: "ok", value: result.bytes };
  }
  const message =
    jsonError(result.text) ?? (result.text.slice(0, 300) || "descarcare");
  return classify(message);
}

export type SpvMessage = {
  id: string;
  uploadIndex: string;
  type: "error" | "sent" | "received" | "buyer" | "other";
  cif: string;
  details: string;
  createdAt: string;
};

const MESSAGE_TYPES: Record<string, SpvMessage["type"]> = {
  "ERORI FACTURA": "error",
  "FACTURA TRIMISA": "sent",
  "FACTURA PRIMITA": "received",
};

/** One page of SPV's messages for a CUI between two moments, newest first. */
export async function listMessages(
  environment: Environment,
  token: string,
  cif: string,
  window: { start: number; end: number },
  page: number,
  filter?: "E" | "T" | "P" | "R",
): Promise<Outcome<{ messages: SpvMessage[]; pages: number }>> {
  const query = new URLSearchParams({
    cif: cifOf(cif),
    startTime: String(window.start),
    endTime: String(window.end),
    pagina: String(page),
  });
  if (filter) {
    query.set("filtru", filter);
  }
  const result = await call(
    `${endpoints(environment).api}/listaMesajePaginatieFactura?${query}`,
    { headers: bearer(token) },
  );
  if (isOutcome(result)) {
    return result;
  }
  return readMessages(result.text);
}

/** SPV's list of messages, or the error it sent instead. */
export function readMessages(
  text: string,
): Outcome<{ messages: SpvMessage[]; pages: number }> {
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {
      kind: "unavailable",
      message: text.slice(0, 200) || "lista",
      reached: true,
    };
  }
  const error = typeof body.eroare === "string" ? body.eroare : undefined;
  // No messages in the window is an answer, not a failure.
  if (error && /^Nu exista mesaje/i.test(error)) {
    return { kind: "ok", value: { messages: [], pages: 0 } };
  }
  if (error) {
    return classify(error);
  }
  const raw = Array.isArray(body.mesaje) ? body.mesaje : [];
  const text_ = (value: unknown) =>
    typeof value === "string" || typeof value === "number" ? String(value) : "";
  const messages = raw.map((entry): SpvMessage => {
    const fields = (entry ?? {}) as Record<string, unknown>;
    const tip = text_(fields.tip).trim().toUpperCase();
    return {
      id: text_(fields.id),
      uploadIndex: text_(fields.id_solicitare),
      type: MESSAGE_TYPES[tip] ?? (tip.startsWith("MESAJ") ? "buyer" : "other"),
      cif: text_(fields.cif),
      details: text_(fields.detalii),
      createdAt: text_(fields.data_creare),
    };
  });
  const pages = Number(body.numar_total_pagini);
  return {
    kind: "ok",
    value: { messages, pages: Number.isFinite(pages) ? pages : 1 },
  };
}

export type Archive = {
  // The invoice as ANAF got it, with its number and date, when accepted.
  invoiceXml?: string;
  invoiceCode?: string;
  issueDate?: string;
  hasSignature: boolean;
  // ANAF's errors, when it rejected the invoice.
  errors: string[];
};

/** What's in ANAF's .zip: {index}.xml and semnatura_{index}.xml. */
export function readArchive(zip: Uint8Array): Archive | null {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip);
  } catch {
    return null;
  }
  let hasSignature = false;
  let main: string | undefined;
  for (const [name, bytes] of Object.entries(files)) {
    const file = name.split("/").at(-1) ?? name;
    if (/^semnatura_/i.test(file)) {
      hasSignature = true;
    } else if (/\.xml$/i.test(file)) {
      main = strFromU8(bytes);
    }
  }
  if (main === undefined) {
    return { hasSignature, errors: [] };
  }
  // A rejection: <header xmlns="mfp:anaf:dgti:efactura:mesajEroriFactuta:v1">.
  if (
    /mesajEroriFactuta|<(\w+:)?Error\b/.test(main) &&
    !/<(\w+:)?Invoice\b/.test(main)
  ) {
    return { hasSignature, errors: xmlErrors(main) };
  }
  // The invoice's own number and date: the first cbc:ID and cbc:IssueDate,
  // which UBL puts before any part that has its own.
  const code = /<cbc:ID\b[^>]*>([^<]*)<\/cbc:ID>/.exec(main)?.[1];
  const issueDate = /<cbc:IssueDate>([^<]*)<\/cbc:IssueDate>/.exec(main)?.[1];
  return {
    invoiceXml: main,
    invoiceCode: code ? decodeXml(code).trim() : undefined,
    issueDate: issueDate?.trim(),
    hasSignature,
    errors: [],
  };
}
