import { v } from "convex/values";
import { strToU8, zipSync } from "fflate";
import { internal } from "../_generated/api";
import {
  httpAction,
  internalMutation,
  internalQuery,
} from "../_generated/server";
import { romanianDateTime } from "../lib/dates";
import { appOrigin } from "../lib/redirects";
import { newToken } from "../lib/tokens";
import { cifOf, decodeXml } from "./anaf";
import {
  CALLBACK_PATH,
  SIMULATOR_CLIENT,
  SIMULATOR_PATH,
  simulatorOn,
} from "./config";

// A stand-in for ANAF on the deployment itself, for trying the whole way
// without a qualified certificate or an ANAF application: a sign-in page
// with one button, tokens, uploads checked in seconds, the .zip answers and
// SPV's list of messages, in ANAF's formats. Only ANAF_SIMULATOR=on turns
// it on; otherwise every address here answers 404.
//
// What it decides: an invoice whose XML holds the word RESPINS (in its
// note, say) is rejected, and so is one with the number and date of an
// invoice it accepted before, as ANAF refuses duplicates. Everything else
// is accepted about 15 seconds after the upload.

const DAY_MS = 24 * 60 * 60 * 1000;
const READY_MS = 15 * 1000;
const ACCESS_DAYS = 90;
const REFRESH_DAYS = 365;
const ISSUER = "devize-anaf-simulator";
const KEEP_MS = 7 * DAY_MS;

function base64Url(text: string): string {
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A token shaped like ANAF's JWTs, which only the simulator takes. */
function simulatedToken(kind: "access" | "refresh", days: number): string {
  const payload = {
    iss: ISSUER,
    kind,
    jti: newToken(),
    exp: Math.floor((Date.now() + days * DAY_MS) / 1000),
  };
  return `${base64Url(JSON.stringify({ alg: "none", typ: "JWT" }))}.${base64Url(JSON.stringify(payload))}.sim`;
}

function tokenKind(token: string): "access" | "refresh" | null {
  const payload = token.split(".")[1];
  if (!payload || !token.endsWith(".sim")) {
    return null;
  }
  try {
    const json = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { iss?: unknown; kind?: unknown; exp?: unknown };
    if (
      json.iss !== ISSUER ||
      typeof json.exp !== "number" ||
      json.exp * 1000 < Date.now()
    ) {
      return null;
    }
    return json.kind === "access" || json.kind === "refresh" ? json.kind : null;
  } catch {
    return null;
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';

function xmlResponse(body: string, status = 200): Response {
  return new Response(XML_HEAD + body, {
    status,
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}

/** ANAF's yyyyMMddHHmm, in Romania's time. */
function anafTime(timestamp: number): string {
  return romanianDateTime(timestamp).replace(/[-T:]/g, "");
}

const notFound = () => new Response("Not found", { status: 404 });

/** The invoice's number and date, as the simulator tells duplicates. */
function invoiceKey(xml: string): string | null {
  const code = /<cbc:ID\b[^>]*>([^<]*)<\/cbc:ID>/.exec(xml)?.[1];
  const date = /<cbc:IssueDate>([^<]*)<\/cbc:IssueDate>/.exec(xml)?.[1];
  return code && date ? `${decodeXml(code).trim()}|${date.trim()}` : null;
}

export const store = internalMutation({
  args: { cif: v.string(), xml: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const key = invoiceKey(args.xml);
    const earlier = await ctx.db
      .query("efacturaSimulatorUploads")
      .withIndex("by_cif", (q) => q.eq("cif", args.cif))
      .order("desc")
      .take(500);
    const duplicate =
      key !== null &&
      earlier.some(
        (row) => row.verdict === "ok" && invoiceKey(row.xml) === key,
      );
    const errors = duplicate
      ? [
          "E: Factura a mai fost transmisă: duplicat al unei facturi validate (aceleași număr, dată și emitent).",
        ]
      : /RESPINS/i.test(args.xml)
        ? [
            "E: validari globale  eroare: [BR-RO-SIM] Simulatorul ANAF respinge facturile care conțin cuvântul RESPINS.",
          ]
        : [];
    let uploadIndex = "";
    do {
      uploadIndex = String(5_000_000_000 + Math.floor(Math.random() * 1e9));
    } while (
      await ctx.db
        .query("efacturaSimulatorUploads")
        .withIndex("by_uploadIndex", (q) => q.eq("uploadIndex", uploadIndex))
        .first()
    );
    await ctx.db.insert("efacturaSimulatorUploads", {
      uploadIndex,
      cif: args.cif,
      xml: args.xml,
      verdict: errors.length > 0 ? "nok" : "ok",
      errors,
      readyAt: now + READY_MS,
    });
    return uploadIndex;
  },
});

const simulatedUpload = v.object({
  uploadIndex: v.string(),
  cif: v.string(),
  xml: v.string(),
  verdict: v.union(v.literal("ok"), v.literal("nok")),
  errors: v.array(v.string()),
  readyAt: v.number(),
});

export const find = internalQuery({
  args: { uploadIndex: v.string() },
  returns: v.union(simulatedUpload, v.null()),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("efacturaSimulatorUploads")
      .withIndex("by_uploadIndex", (q) => q.eq("uploadIndex", args.uploadIndex))
      .first();
    return row
      ? {
          uploadIndex: row.uploadIndex,
          cif: row.cif,
          xml: row.xml,
          verdict: row.verdict,
          errors: row.errors,
          readyAt: row.readyAt,
        }
      : null;
  },
});

export const listFor = internalQuery({
  args: { cif: v.string(), start: v.number(), end: v.number() },
  returns: v.array(simulatedUpload),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("efacturaSimulatorUploads")
      .withIndex("by_cif", (q) => q.eq("cif", args.cif))
      .order("desc")
      .take(500);
    return rows
      .filter((row) => row.readyAt >= args.start && row.readyAt <= args.end)
      .map((row) => ({
        uploadIndex: row.uploadIndex,
        cif: row.cif,
        xml: row.xml,
        verdict: row.verdict,
        errors: row.errors,
        readyAt: row.readyAt,
      }));
  },
});

/** Every day: what was uploaded to the simulator more than a week ago goes. */
export const forget = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db
      .query("efacturaSimulatorUploads")
      .withIndex("by_readyAt", (q) => q.lt("readyAt", Date.now() - KEEP_MS))
      .take(500);
    for (const row of old) {
      await ctx.db.delete("efacturaSimulatorUploads", row._id);
    }
    return null;
  },
});

/** The sign-in page: where ANAF would ask for the qualified certificate. */
function authorizePage(url: URL): Response {
  const redirectUri = url.searchParams.get("redirect_uri") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const clientId = url.searchParams.get("client_id");
  const origin = appOrigin(redirectUri);
  if (
    clientId !== SIMULATOR_CLIENT.clientId ||
    !origin ||
    redirectUri !== `${origin}${CALLBACK_PATH}`
  ) {
    return new Response("Cerere OAuth greșită pentru simulator.", {
      status: 400,
    });
  }
  const back = (fields: Record<string, string>) =>
    escapeXml(`${redirectUri}?${new URLSearchParams({ ...fields, state })}`);
  const code = `SIM-${newToken()}`;
  const html = `<!DOCTYPE html>
<html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Simulator ANAF – autorizare</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#1a1a1a}
.box{border:1px solid #ddd;border-radius:12px;padding:1.5rem}h1{font-size:1.25rem;margin:0 0 .5rem}
p{color:#555}a{display:inline-block;margin:.5rem .5rem 0 0;padding:.6rem 1rem;border-radius:8px;text-decoration:none}
.yes{background:#1a1a1a;color:#fff}.no{border:1px solid #ccc;color:#1a1a1a}</style></head>
<body><div class="box"><h1>Simulator ANAF</h1>
<p>Aici ANAF ți-ar cere certificatul calificat de pe token. Simulatorul nu cere nimic: alege ce răspunde ANAF.</p>
<a class="yes" href="${back({ code })}">Autorizează Devize</a>
<a class="no" href="${back({ error: "access_denied" })}">Refuză</a></div></body></html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function bearer(request: Request): boolean {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "");
  return tokenKind(token) === "access";
}

const unauthorized = () =>
  Response.json(
    { error: "invalid_token", error_description: "Token invalid" },
    { status: 401 },
  );

/** ANAF's OAuth token endpoint: codes and refresh tokens for new tokens. */
async function tokenEndpoint(request: Request): Promise<Response> {
  const form = new URLSearchParams(await request.text());
  const basic = request.headers.get("Authorization")?.replace(/^Basic\s+/i, "");
  const [headerId, headerSecret] = basic ? atob(basic).split(":") : [];
  const clientId = form.get("client_id") ?? headerId;
  const clientSecret = form.get("client_secret") ?? headerSecret;
  if (
    clientId !== SIMULATOR_CLIENT.clientId ||
    clientSecret !== SIMULATOR_CLIENT.clientSecret
  ) {
    return Response.json({ error: "invalid_client" }, { status: 401 });
  }
  const grant = form.get("grant_type");
  const valid =
    (grant === "authorization_code" &&
      (form.get("code") ?? "").startsWith("SIM-")) ||
    (grant === "refresh_token" &&
      tokenKind(form.get("refresh_token") ?? "") === "refresh");
  if (!valid) {
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  }
  return Response.json({
    access_token: simulatedToken("access", ACCESS_DAYS),
    refresh_token: simulatedToken("refresh", REFRESH_DAYS),
    token_type: "Bearer",
    expires_in: ACCESS_DAYS * 24 * 60 * 60,
  });
}

export const simulatorGet = httpAction(async (ctx, request) => {
  if (!simulatorOn()) {
    return notFound();
  }
  const url = new URL(request.url);
  const path = url.pathname.slice(SIMULATOR_PATH.length);
  if (path === "/oauth/authorize") {
    return authorizePage(url);
  }
  if (!bearer(request)) {
    return unauthorized();
  }
  const now = Date.now();
  if (path === "/FCTEL/rest/stareMesaj") {
    const uploadIndex = url.searchParams.get("id_incarcare") ?? "";
    const row = await ctx.runQuery(internal.efactura.simulator.find, {
      uploadIndex,
    });
    const ns = 'xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1"';
    if (!row) {
      return xmlResponse(
        `<header ${ns}><Errors errorMessage="Nu aveti dreptul de inteorgare pentru id_incarcare= ${escapeXml(uploadIndex)}"/></header>`,
      );
    }
    if (row.readyAt > now) {
      return xmlResponse(`<header ${ns} stare="in prelucrare"/>`);
    }
    return xmlResponse(
      `<header ${ns} stare="${row.verdict}" id_descarcare="3${row.uploadIndex}"/>`,
    );
  }
  if (path === "/FCTEL/rest/descarcare") {
    const id = url.searchParams.get("id") ?? "";
    const row = id.startsWith("3")
      ? await ctx.runQuery(internal.efactura.simulator.find, {
          uploadIndex: id.slice(1),
        })
      : null;
    if (!row || row.readyAt > now) {
      return Response.json({
        eroare: `Pentru id=${id} nu exista inregistrata nici o factura`,
        titlu: "Descarcare mesaj",
      });
    }
    const main =
      row.verdict === "ok"
        ? row.xml
        : `${XML_HEAD}<header xmlns="mfp:anaf:dgti:efactura:mesajEroriFactuta:v1" Index_incarcare="${row.uploadIndex}" Cif_emitent="${row.cif}">${row.errors
            .map((error) => `<Error errorMessage="${escapeXml(error)}"/>`)
            .join("")}</header>`;
    const zip = zipSync({
      [`${row.uploadIndex}.xml`]: strToU8(main),
      [`semnatura_${row.uploadIndex}.xml`]: strToU8(
        `${XML_HEAD}<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignatureValue>SIMULATOR</SignatureValue></Signature>`,
      ),
    });
    return new Response(zip, {
      headers: { "Content-Type": "application/zip" },
    });
  }
  if (path === "/FCTEL/rest/listaMesajePaginatieFactura") {
    const cif = cifOf(url.searchParams.get("cif") ?? "");
    const start = Number(url.searchParams.get("startTime"));
    const end = Number(url.searchParams.get("endTime"));
    const filter = url.searchParams.get("filtru");
    const rows = (
      await ctx.runQuery(internal.efactura.simulator.listFor, {
        cif,
        start,
        end: Math.min(end, now),
      })
    ).filter((row) =>
      filter === "T"
        ? row.verdict === "ok"
        : filter === "E"
          ? row.verdict === "nok"
          : filter !== "P" && filter !== "R",
    );
    if (rows.length === 0) {
      return Response.json({
        eroare: "Nu exista mesaje in intervalul selectat",
        titlu: "Lista Mesaje",
      });
    }
    return Response.json({
      mesaje: rows.map((row) => ({
        data_creare: anafTime(row.readyAt),
        cif: row.cif,
        id_solicitare: row.uploadIndex,
        detalii:
          row.verdict === "ok"
            ? `Factura cu id_incarcare=${row.uploadIndex} emisa de cif_emitent=${row.cif} pentru cif_beneficiar=0`
            : `Erori de validare identificate la factura transmisa cu id_incarcare=${row.uploadIndex}`,
        tip: row.verdict === "ok" ? "FACTURA TRIMISA" : "ERORI FACTURA",
        id: `3${row.uploadIndex}`,
      })),
      numar_inregistrari_in_pagina: rows.length,
      numar_total_inregistrari_per_pagina: 500,
      numar_total_inregistrari: rows.length,
      numar_total_pagini: 1,
      index_pagina_curenta: 1,
      serial: "SIMULATOR",
      cui: cif,
      titlu: "Lista Mesaje",
    });
  }
  return notFound();
});

export const simulatorPost = httpAction(async (ctx, request) => {
  if (!simulatorOn()) {
    return notFound();
  }
  const url = new URL(request.url);
  const path = url.pathname.slice(SIMULATOR_PATH.length);
  if (path === "/oauth/token") {
    return await tokenEndpoint(request);
  }
  if (!bearer(request)) {
    return unauthorized();
  }
  if (path === "/FCTEL/rest/upload") {
    const ns = 'xmlns="mfp:anaf:dgti:spv:respUploadFisier:v1"';
    const stamp = `dateResponse="${anafTime(Date.now())}"`;
    const cif = cifOf(url.searchParams.get("cif") ?? "");
    const xml = await request.text();
    if (url.searchParams.get("standard") !== "UBL" || !/^\d{2,10}$/.test(cif)) {
      return xmlResponse(
        `<header ${ns} ${stamp} ExecutionStatus="1"><Errors errorMessage="Parametrii standard si cif sunt obligatorii"/></header>`,
      );
    }
    if (!/<(\w+:)?Invoice\b/.test(xml)) {
      return xmlResponse(
        `<header ${ns} ${stamp} ExecutionStatus="1"><Errors errorMessage="Fisierul transmis nu este o factura UBL valida"/></header>`,
      );
    }
    const uploadIndex = await ctx.runMutation(
      internal.efactura.simulator.store,
      { cif, xml },
    );
    return xmlResponse(
      `<header ${ns} ${stamp} ExecutionStatus="0" index_incarcare="${uploadIndex}"/>`,
    );
  }
  return notFound();
});
