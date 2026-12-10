import { afterEach, describe, expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";
import {
  cifOf,
  decodeXml,
  readArchive,
  readMessages,
  readState,
  readTokens,
  readUpload,
} from "./anaf";
import { seal, unseal } from "./crypto";
import { clearAnafEnv, jwt } from "./test.helper";

afterEach(() => {
  clearAnafEnv();
});

describe("ANAF's answers", () => {
  test("an upload gives its index, or the errors that kept it out", () => {
    expect(
      readUpload(
        '<?xml version="1.0"?><header xmlns="mfp:anaf:dgti:spv:respUploadFisier:v1" dateResponse="202108051140" ExecutionStatus="0" index_incarcare="3828"/>',
      ),
    ).toEqual({ kind: "ok", value: { uploadIndex: "3828" } });
    expect(
      readUpload(
        '<header ExecutionStatus="1"><Errors errorMessage="Fisierul transmis nu este valid. cvc-complex-type.2.4.a: &quot;cbc:ID&quot; lipsa"/></header>',
      ),
    ).toEqual({
      kind: "error",
      message:
        'Fisierul transmis nu este valid. cvc-complex-type.2.4.a: "cbc:ID" lipsa',
      errors: [
        'Fisierul transmis nu este valid. cvc-complex-type.2.4.a: "cbc:ID" lipsa',
      ],
    });
    // A certificate without rights over the CUI, and a daily limit.
    expect(
      readUpload(
        '<header ExecutionStatus="1"><Errors errorMessage="Nu exista niciun CIF petru care sa aveti drept in SPV"/></header>',
      ).kind,
    ).toBe("no_access");
    expect(
      readUpload(
        '{"eroare":"S-au facut deja 1000 de incarcari in cursul zilei","titlu":"Upload"}',
      ).kind,
    ).toBe("limit");
  });

  test("an upload's state: being checked, accepted, rejected", () => {
    expect(readState('<header stare="in prelucrare"/>')).toEqual({
      kind: "ok",
      value: { state: "processing" },
    });
    expect(readState('<header stare="ok" id_descarcare="1234"/>')).toEqual({
      kind: "ok",
      value: { state: "ok", downloadId: "1234" },
    });
    expect(readState('<header stare="nok" id_descarcare="99"/>')).toEqual({
      kind: "ok",
      value: { state: "nok", downloadId: "99", errors: [] },
    });
    expect(
      readState(
        '<header stare="XML cu erori nepreluat de sistem"><Errors errorMessage="XML invalid"/></header>',
      ),
    ).toEqual({
      kind: "ok",
      value: { state: "invalid_xml", errors: ["XML invalid"] },
    });
    expect(
      readState(
        '<header><Errors errorMessage="Nu aveti dreptul de inteorgare pentru id_incarcare= 18"/></header>',
      ).kind,
    ).toBe("no_access");
  });

  test("SPV's list of messages, and an empty window", () => {
    expect(
      readMessages(
        JSON.stringify({
          mesaje: [
            {
              data_creare: "202612101415",
              cif: "2816464",
              id_solicitare: "5001120362",
              detalii:
                "Factura cu id_incarcare=5001120362 emisa de cif_emitent=2816464 pentru cif_beneficiar=12345674",
              tip: "FACTURA TRIMISA",
              id: "3001293434",
            },
            { tip: "FACTURA PRIMITA", id: 7, id_solicitare: 8 },
            { tip: "ERORI FACTURA", id: "9", id_solicitare: "10" },
          ],
          numar_total_pagini: 2,
        }),
      ),
    ).toEqual({
      kind: "ok",
      value: {
        messages: [
          {
            id: "3001293434",
            uploadIndex: "5001120362",
            type: "sent",
            cif: "2816464",
            details:
              "Factura cu id_incarcare=5001120362 emisa de cif_emitent=2816464 pentru cif_beneficiar=12345674",
            createdAt: "202612101415",
          },
          {
            id: "7",
            uploadIndex: "8",
            type: "received",
            cif: "",
            details: "",
            createdAt: "",
          },
          {
            id: "9",
            uploadIndex: "10",
            type: "error",
            cif: "",
            details: "",
            createdAt: "",
          },
        ],
        pages: 2,
      },
    });
    expect(
      readMessages(
        '{"eroare":"Nu exista mesaje in ultimele 1 zile","titlu":"Lista Mesaje"}',
      ),
    ).toEqual({ kind: "ok", value: { messages: [], pages: 0 } });
    expect(
      readMessages(
        '{"eroare":"S-au facut deja 1500 de interogari de tip lista mesaje de catre CUI=2816464 in cursul zilei"}',
      ).kind,
    ).toBe("limit");
  });

  test("ANAF's .zip: the signed invoice's number and date, or its errors", () => {
    const accepted = zipSync({
      "3828.xml": strToU8(
        '<Invoice xmlns:cbc="x"><cbc:CustomizationID>urn</cbc:CustomizationID><cbc:ID>DVZ-0001</cbc:ID><cbc:IssueDate>2026-12-10</cbc:IssueDate><cac:AccountingSupplierParty><cbc:ID>other</cbc:ID></cac:AccountingSupplierParty></Invoice>',
      ),
      "semnatura_3828.xml": strToU8("<Signature/>"),
    });
    expect(readArchive(accepted)).toMatchObject({
      invoiceCode: "DVZ-0001",
      issueDate: "2026-12-10",
      hasSignature: true,
      errors: [],
    });
    const rejected = zipSync({
      "3829.xml": strToU8(
        '<header xmlns="mfp:anaf:dgti:efactura:mesajEroriFactuta:v1" Index_incarcare="3829"><Error errorMessage="E: [BR-RO-100] Codul județului lipsește &amp; altele"/></header>',
      ),
    });
    expect(readArchive(rejected)).toEqual({
      hasSignature: false,
      errors: ["E: [BR-RO-100] Codul județului lipsește & altele"],
    });
    expect(readArchive(strToU8("not a zip"))).toBeNull();
  });

  test("tokens last what ANAF says, or what their JWT says", () => {
    const now = Date.UTC(2026, 11, 10);
    const access = jwt(90);
    const refresh = jwt(365);
    expect(
      readTokens(
        { access_token: access, refresh_token: refresh, expires_in: 3600 },
        now,
      ),
    ).toMatchObject({ accessExpiresAt: now + 3_600_000 });
    const fromJwt = readTokens(
      { access_token: access, refresh_token: refresh },
      now,
    );
    expect((fromJwt?.refreshExpiresAt ?? 0) - Date.now()).toBeGreaterThan(
      364 * 86_400_000,
    );
    expect(readTokens({ error: "invalid_grant" }, now)).toBeNull();
  });

  test("small things", () => {
    expect(cifOf("RO 2816464")).toBe("2816464");
    expect(decodeXml("a &lt;b&gt; &#x219; &#539; &amp;amp;")).toBe(
      "a <b> ș ț &amp;",
    );
  });
});

describe("tokens at rest", () => {
  test("are sealed under the application's secret, for one environment", async () => {
    process.env.ANAF_CLIENT_ID = "client";
    process.env.ANAF_CLIENT_SECRET = "secret one";
    const sealed = await seal("the-access-token", "prod");
    expect(sealed).toStartWith("v1.");
    expect(sealed).not.toContain("the-access-token");
    expect(await unseal(sealed, "prod")).toBe("the-access-token");
    // Another environment's key, or a new secret, opens nothing.
    expect(await unseal(sealed, "test")).toBeNull();
    process.env.ANAF_CLIENT_SECRET = "secret two";
    expect(await unseal(sealed, "prod")).toBeNull();
    expect(await unseal("plain", "prod")).toBeNull();
  });
});
