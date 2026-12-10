import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { issuedAdvance } from "../invoices/test.helper";
import { setup, type TestConvex } from "../test.helper";
import {
  acceptedZip,
  anafEnv,
  clearAnafEnv,
  connect,
  fakeAnaf,
  later,
  rejectedZip,
  runScheduled,
  state,
  tokens,
  uploaded,
} from "./test.helper";

const realFetch = globalThis.fetch;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TODAY = "2026-12-10";

beforeEach(() => {
  setSystemTime(new Date(`${TODAY}T10:00:00Z`));
  anafEnv();
});

afterEach(() => {
  globalThis.fetch = realFetch;
  clearAnafEnv();
  setSystemTime();
});

const noMessages = () =>
  Response.json({ eroare: "Nu exista mesaje in intervalul selectat" });

/** An issued invoice of a firm connected to SPV. */
async function connectedFirm(
  t: TestConvex,
  environment: "prod" | "test" = "prod",
) {
  const deviz = await issuedAdvance(t);
  await connect(deviz.firm, deviz.organizationId, environment);
  fakeAnaf({ listaMesajePaginatieFactura: noMessages });
  await runScheduled(t);
  const { xml } = await deviz.firm.as.query(api.invoices.xml.forInvoice, {
    invoiceId: deviz.advanceId,
  });
  return { ...deviz, xml };
}

function invoiceOf(
  firm: Awaited<ReturnType<typeof connectedFirm>>["firm"],
  invoiceId: Id<"invoices">,
) {
  return firm.as.query(api.invoices.invoices.get, { invoiceId });
}

describe("sending an invoice to ANAF", () => {
  test("uploads the XML, asks until ANAF has checked it and keeps the signed .zip", async () => {
    const t = setup();
    const { firm, organizationId, advanceId, xml } = await connectedFirm(t);
    const answers = ["in prelucrare", "in prelucrare", "ok"];
    const calls = fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      upload: () => uploaded("5001"),
      stareMesaj: () => state(answers.shift() ?? "ok", "3001"),
      descarcare: () => acceptedZip("5001", xml),
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    expect((await invoiceOf(firm, advanceId)).efactura).toMatchObject({
      status: "uploading",
      environment: "prod",
    });
    await runScheduled(t);

    const upload = calls.find((call) => call.url.pathname.endsWith("upload"));
    expect(upload?.method).toBe("POST");
    expect(upload?.url.searchParams.get("standard")).toBe("UBL");
    expect(upload?.url.searchParams.get("cif")).toBe("2816464");
    expect(upload?.url.origin).toBe("https://api.anaf.ro");
    expect(upload?.url.pathname).toBe("/prod/FCTEL/rest/upload");
    expect(upload?.body).toBe(xml);
    expect(upload?.authorization).toStartWith("Bearer ");
    expect(
      calls.filter((call) => call.url.pathname.endsWith("stareMesaj")),
    ).toHaveLength(3);
    expect(
      calls
        .find((call) => call.url.pathname.endsWith("descarcare"))
        ?.url.searchParams.get("id"),
    ).toBe("3001");

    const invoice = await invoiceOf(firm, advanceId);
    expect(invoice.efactura).toMatchObject({
      status: "accepted",
      environment: "prod",
      uploadIndex: "5001",
      downloadId: "3001",
    });
    const sent = await firm.as.query(api.efactura.send.forInvoice, {
      invoiceId: advanceId,
    });
    expect(sent.canSend).toBe(false);
    expect(sent.uploads).toHaveLength(1);
    expect(sent.uploads[0]).toMatchObject({
      status: "accepted",
      source: "devize",
      checks: 3,
      attempts: 1,
      hasResponse: true,
      requestedBy: "Ana",
      nextRunAt: null,
    });
    const zip = await firm.as.query(api.efactura.send.responseUrl, {
      invoiceId: advanceId,
      uploadId: sent.uploads[0]?._id as Id<"efacturaUploads">,
    });
    expect(zip?.fileName).toBe("ANAF-DVZ-0001-5001.zip");

    // At ANAF it counts as sent: nothing due, no cancelling, no second upload.
    expect(
      await firm.as.query(api.invoices.invoices.efacturaDue, {
        organizationId,
        today: "2026-12-31",
      }),
    ).toMatchObject({
      toSend: 0,
      late: 0,
      firstLate: null,
      spv: { environment: "prod", status: "active", sendable: 0 },
    });
    await expect(
      firm.as.mutation(api.invoices.invoices.cancel, { invoiceId: advanceId }),
    ).rejects.toThrow(/locked/);
    await expect(
      firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId }),
    ).rejects.toThrow(/locked/);
  });

  test("a rejection keeps ANAF's errors from its .zip, and the invoice can go again", async () => {
    const t = setup();
    const { firm, organizationId, advanceId } = await connectedFirm(t);
    fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      upload: () => uploaded("5002"),
      stareMesaj: () => state("nok", "3002"),
      descarcare: () =>
        rejectedZip("5002", [
          "E: validari globale eroare: [BR-RO-110] Adresa cumpărătorului lipsește",
        ]),
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    await runScheduled(t);
    const invoice = await invoiceOf(firm, advanceId);
    expect(invoice.efactura).toMatchObject({
      status: "rejected",
      errors: [
        "E: validari globale eroare: [BR-RO-110] Adresa cumpărătorului lipsește",
      ],
    });
    // ANAF counts a rejected invoice as never sent; the list's button leaves
    // it for someone to read why.
    expect(
      await firm.as.query(api.invoices.invoices.efacturaDue, {
        organizationId,
        today: TODAY,
      }),
    ).toMatchObject({ toSend: 1, spv: { sendable: 0 } });
    const sent = await firm.as.query(api.efactura.send.forInvoice, {
      invoiceId: advanceId,
    });
    expect(sent.canSend).toBe(true);
    expect(sent.uploads[0]?.hasResponse).toBe(true);
    await firm.as.mutation(api.invoices.invoices.cancel, {
      invoiceId: advanceId,
    });
    expect((await invoiceOf(firm, advanceId)).status).toBe("cancelled");
  });

  test("an upload ANAF doesn't answer is tried again, then given up", async () => {
    const t = setup();
    const { firm, advanceId } = await connectedFirm(t);
    let uploads = 0;
    fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      upload: () => {
        uploads++;
        return new Response("Service Unavailable", { status: 503 });
      },
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    await later(t, 0);
    let sent = await firm.as.query(api.efactura.send.forInvoice, {
      invoiceId: advanceId,
    });
    expect(sent.uploads[0]).toMatchObject({
      status: "uploading",
      reason: "unavailable",
      attempts: 1,
    });
    expect((sent.uploads[0]?.nextRunAt ?? 0) - Date.now()).toBe(MINUTE);
    await runScheduled(t);
    sent = await firm.as.query(api.efactura.send.forInvoice, {
      invoiceId: advanceId,
    });
    expect(sent.uploads[0]).toMatchObject({
      status: "failed",
      reason: "unavailable",
      attempts: 6,
    });
    expect(uploads).toBe(6);
    expect((await invoiceOf(firm, advanceId)).efactura.status).toBe("failed");
  });

  test("a token ANAF refuses is renewed once, and the upload goes through", async () => {
    const t = setup();
    const { firm, advanceId, xml } = await connectedFirm(t);
    let refused = true;
    const calls = fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      token: () => tokens("2"),
      upload: () => {
        if (refused) {
          refused = false;
          return new Response("Unauthorized", { status: 401 });
        }
        return uploaded("5003");
      },
      stareMesaj: () => state("ok", "3003"),
      descarcare: () => acceptedZip("5003", xml),
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    await runScheduled(t);
    expect(
      new URLSearchParams(
        calls.find((call) => call.url.pathname.endsWith("token"))?.body,
      ).get("grant_type"),
    ).toBe("refresh_token");
    const uploads = calls.filter((call) =>
      call.url.pathname.endsWith("upload"),
    );
    expect(uploads).toHaveLength(2);
    expect(uploads[0]?.authorization).not.toBe(uploads[1]?.authorization);
    expect((await invoiceOf(firm, advanceId)).efactura.status).toBe("accepted");
  });

  test("a daily limit waits 6 hours", async () => {
    const t = setup();
    const { firm, advanceId } = await connectedFirm(t);
    fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      upload: () =>
        Response.json({
          eroare: "S-au facut deja 1000 de incarcari in cursul zilei",
        }),
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    await later(t, 0);
    const sent = await firm.as.query(api.efactura.send.forInvoice, {
      invoiceId: advanceId,
    });
    expect(sent.uploads[0]).toMatchObject({
      status: "uploading",
      reason: "limit",
    });
    expect((sent.uploads[0]?.nextRunAt ?? 0) - Date.now()).toBe(6 * HOUR);
  });

  test("an invoice ANAF calls a duplicate is found in SPV, from the upload whose answer was lost", async () => {
    const t = setup();
    const { firm, advanceId, xml } = await connectedFirm(t);
    const calls = fakeAnaf({
      upload: () => uploaded("5005"),
      stareMesaj: () => state("nok", "3005"),
      descarcare: (call) =>
        call.url.searchParams.get("id") === "3005"
          ? rejectedZip("5005", ["E: Factura a mai fost transmisa (duplicat)"])
          : acceptedZip("5004", xml),
      listaMesajePaginatieFactura: () =>
        Response.json({
          mesaje: [
            {
              data_creare: "202612101001",
              cif: "2816464",
              id_solicitare: "5004",
              detalii:
                "Factura cu id_incarcare=5004 emisa de cif_emitent=2816464",
              tip: "FACTURA TRIMISA",
              id: "3004",
            },
          ],
          numar_total_pagini: 1,
        }),
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    await runScheduled(t);
    expect(
      calls
        .find((call) =>
          call.url.pathname.endsWith("listaMesajePaginatieFactura"),
        )
        ?.url.searchParams.get("filtru"),
    ).toBe("T");
    const invoice = await invoiceOf(firm, advanceId);
    expect(invoice.efactura).toMatchObject({
      status: "accepted",
      uploadIndex: "5004",
      downloadId: "3004",
    });
    const sent = await firm.as.query(api.efactura.send.forInvoice, {
      invoiceId: advanceId,
    });
    expect(
      sent.uploads.map((upload) => [upload.source, upload.status]),
    ).toEqual([
      ["spv", "accepted"],
      ["devize", "rejected"],
    ]);
    expect(sent.uploads[0]?.hasResponse).toBe(true);
  });

  test("a sending whose run was lost starts again within minutes", async () => {
    const t = setup();
    const { firm, advanceId, xml } = await connectedFirm(t);
    fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      upload: () => uploaded("5006"),
      stareMesaj: () => state("ok", "3006"),
      descarcare: () => acceptedZip("5006", xml),
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    // The scheduled run never happens: its time moves on, as if it failed.
    const uploadId = await t.run(async (ctx) => {
      const upload = await ctx.db.query("efacturaUploads").first();
      if (!upload) {
        throw new Error("no upload");
      }
      await ctx.db.patch("efacturaUploads", upload._id, {
        nextRunAt: Date.now() - HOUR,
      });
      return upload._id;
    });
    await runScheduled(t);
    expect(
      (await t.run((ctx) => ctx.db.get("efacturaUploads", uploadId)))?.status,
    ).toBe("queued");
    await t.mutation(internal.efactura.send.sweep, {});
    await runScheduled(t);
    expect((await invoiceOf(firm, advanceId)).efactura.status).toBe("accepted");
  });

  test("ANAF's test system counts for nothing: the invoice is still to send, and can go to ANAF itself", async () => {
    const t = setup();
    const { firm, organizationId, advanceId, xml } = await connectedFirm(
      t,
      "test",
    );
    const calls = fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      upload: () => uploaded("7001"),
      stareMesaj: () => state("ok", "8001"),
      descarcare: () => acceptedZip("7001", xml),
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    await runScheduled(t);
    expect(
      calls.find((call) => call.url.pathname.endsWith("upload"))?.url.pathname,
    ).toBe("/test/FCTEL/rest/upload");
    expect((await invoiceOf(firm, advanceId)).efactura).toMatchObject({
      status: "accepted",
      environment: "test",
    });
    expect(
      await firm.as.query(api.invoices.invoices.efacturaDue, {
        organizationId,
        today: TODAY,
      }),
    ).toMatchObject({ toSend: 1, spv: { environment: "test", sendable: 0 } });
    // Once more to the test system: no. To ANAF itself: yes.
    await expect(
      firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId }),
    ).rejects.toThrow(/locked/);
    await connect(firm, organizationId, "prod");
    fakeAnaf({ listaMesajePaginatieFactura: noMessages });
    await runScheduled(t);
    expect(
      (
        await firm.as.query(api.efactura.send.forInvoice, {
          invoiceId: advanceId,
        })
      ).canSend,
    ).toBe(true);
    expect(
      await firm.as.query(api.invoices.invoices.efacturaDue, {
        organizationId,
        today: TODAY,
      }),
    ).toMatchObject({ toSend: 1, spv: { environment: "prod", sendable: 1 } });
  });

  test("needs a working connection", async () => {
    const t = setup();
    const { firm, advanceId } = await issuedAdvance(t);
    await expect(
      firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId }),
    ).rejects.toThrow(/efacturaConnection/);
  });

  test("sends every invoice still to send, and only those", async () => {
    const t = setup();
    const { firm, organizationId, advanceId, estimateId, xml } =
      await connectedFirm(t);
    const finalId = await firm.as.mutation(api.invoices.invoices.createFinal, {
      estimateId,
    });
    await firm.as.mutation(api.invoices.invoices.update, {
      invoiceId: finalId,
      buyer: {
        address: "Bd. Unirii 5",
        city: "Sector 3",
        county: "bucuresti",
        cui: "1900101123456",
      },
    });
    await firm.as.mutation(api.invoices.invoices.issue, { invoiceId: finalId });
    let index = 9000;
    fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      upload: () => uploaded(String(++index)),
      stareMesaj: (call) =>
        state("ok", `3${call.url.searchParams.get("id_incarcare")}`),
      descarcare: () => acceptedZip("9001", xml),
    });
    expect(
      await firm.as.mutation(api.efactura.send.sendAll, { organizationId }),
    ).toBe(2);
    // Both on their way: nothing more to send.
    expect(
      await firm.as.mutation(api.efactura.send.sendAll, { organizationId }),
    ).toBe(0);
    await runScheduled(t);
    expect((await invoiceOf(firm, advanceId)).efactura.status).toBe("accepted");
    expect((await invoiceOf(firm, finalId)).efactura.status).toBe("accepted");
  });

  test("a deleted firm takes its sendings and ANAF's files", async () => {
    const t = setup();
    const { firm, organizationId, advanceId, xml } = await connectedFirm(t);
    fakeAnaf({
      listaMesajePaginatieFactura: noMessages,
      upload: () => uploaded("5010"),
      stareMesaj: () => state("ok", "3010"),
      descarcare: () => acceptedZip("5010", xml),
    });
    await firm.as.mutation(api.efactura.send.send, { invoiceId: advanceId });
    await runScheduled(t);
    const storageId = await t.run(async (ctx) => {
      const upload = await ctx.db.query("efacturaUploads").first();
      return upload?.responseStorageId;
    });
    expect(storageId).toBeDefined();
    await t.mutation(internal.accounts.cleanup.deleteOrganization, {
      organizationId,
    });
    await runScheduled(t);
    const left = await t.run(async (ctx) => ({
      uploads: (await ctx.db.query("efacturaUploads").collect()).length,
      connections: (await ctx.db.query("efacturaConnections").collect()).length,
      file: storageId ? await ctx.db.system.get("_storage", storageId) : null,
    }));
    expect(left).toEqual({ uploads: 0, connections: 0, file: null });
  });
});
