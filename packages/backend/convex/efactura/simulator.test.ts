import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import { unzipSync } from "fflate";
import { api } from "../_generated/api";
import { billedDeviz, ionAtHome } from "../invoices/test.helper";
import { setup, type TestConvex } from "../test.helper";
import {
  CONVEX_SITE,
  clearAnafEnv,
  later,
  runScheduled,
  SITE,
} from "./test.helper";

// The whole way through the simulator on the deployment itself: the sign-in
// page, tokens, the upload, ANAF's checks, the .zip and SPV's list, with
// ANAF_SIMULATOR=on and no ANAF application at all.

const realFetch = globalThis.fetch;

beforeEach(() => {
  setSystemTime(new Date("2026-12-10T10:00:00Z"));
  process.env.SITE_URL = SITE;
  process.env.CONVEX_SITE_URL = CONVEX_SITE;
  process.env.ANAF_SIMULATOR = "on";
});

afterEach(() => {
  globalThis.fetch = realFetch;
  clearAnafEnv();
  setSystemTime();
});

/** Sends the requests for the deployment's own address to its HTTP routes. */
function throughSimulator(t: TestConvex) {
  const paths: string[] = [];
  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = new URL(String(input));
    if (url.origin === CONVEX_SITE) {
      paths.push(url.pathname);
      return await t.fetch(`${url.pathname}${url.search}`, init);
    }
    // ANAF's public register, asked about the buyer: finds nothing.
    return Response.json({ found: [], notFound: [] });
  }) as typeof fetch;
  return paths;
}

/** An issued invoice of Ana's firm; its note goes into the XML. */
async function issued(t: TestConvex, notes?: string) {
  const deviz = await billedDeviz(t);
  const { firm, estimateId } = deviz;
  const invoiceId = await firm.as.mutation(
    api.invoices.invoices.createAdvance,
    {
      estimateId,
    },
  );
  await firm.as.mutation(api.invoices.invoices.update, {
    invoiceId,
    buyer: ionAtHome,
    ...(notes ? { notes } : {}),
  });
  await firm.as.mutation(api.invoices.invoices.issue, { invoiceId });
  return { ...deviz, invoiceId };
}

/** Connects the firm to the simulator by its sign-in page's first button. */
async function connectToSimulator(
  t: TestConvex,
  deviz: Awaited<ReturnType<typeof issued>>,
) {
  const { firm, organizationId } = deviz;
  const status = await firm.as.query(api.efactura.connection.get, {
    organizationId,
  });
  expect(status.available).toEqual(["simulator"]);
  const address = await firm.as.mutation(api.efactura.connection.start, {
    organizationId,
    environment: "simulator",
    origin: SITE,
  });
  expect(address).toStartWith(`${CONVEX_SITE}/anaf-sim/oauth/authorize?`);
  const page = await (await fetch(address)).text();
  const yes = /<a class="yes" href="([^"]+)"/.exec(page)?.[1] ?? "";
  const callback = yes.replace(/&amp;/g, "&");
  expect(callback).toStartWith(`${CONVEX_SITE}/efactura/callback?`);
  // The deployment sends the member on to the app's billing settings.
  const answer = await fetch(callback);
  expect(answer.status).toBe(302);
  const back = new URL(answer.headers.get("Location") ?? "");
  expect(`${back.origin}${back.pathname}`).toBe(`${SITE}/settings/billing`);
  expect(back.searchParams.has("code")).toBe(false);
  const result = await firm.as.action(api.efactura.connection.finish, {
    state: back.searchParams.get("anaf_state") ?? "",
    code: back.searchParams.get("anaf_code") ?? "",
  });
  expect(result).toMatchObject({
    outcome: "connected",
    environment: "simulator",
  });
  await runScheduled(t);
}

describe("the ANAF simulator", () => {
  test("connects, takes the invoice, accepts it in seconds and hands back the signed .zip", async () => {
    const t = setup();
    throughSimulator(t);
    const deviz = await issued(t);
    const { firm, organizationId, invoiceId } = deviz;
    await connectToSimulator(t, deviz);
    expect(
      (await firm.as.query(api.efactura.connection.get, { organizationId }))
        .connection,
    ).toMatchObject({ environment: "simulator", status: "active" });

    await firm.as.mutation(api.efactura.send.send, { invoiceId });
    await runScheduled(t);

    const invoice = await firm.as.query(api.invoices.invoices.get, {
      invoiceId,
    });
    expect(invoice.efactura).toMatchObject({
      status: "accepted",
      environment: "simulator",
    });
    expect(invoice.efactura.uploadIndex).toBeDefined();
    const sent = await firm.as.query(api.efactura.send.forInvoice, {
      invoiceId,
    });
    // Accepted there once: not again to the same place.
    expect(sent.canSend).toBe(false);
    const upload = sent.uploads[0];
    expect(upload).toMatchObject({ status: "accepted", hasResponse: true });
    const zip = await t.run(async (ctx) => {
      const row = await ctx.db
        .query("efacturaUploads")
        .withIndex("by_invoiceId", (q) => q.eq("invoiceId", invoiceId))
        .first();
      const blob = row?.responseStorageId
        ? await ctx.storage.get(row.responseStorageId)
        : null;
      return blob ? await blob.arrayBuffer() : null;
    });
    const files = Object.keys(
      unzipSync(new Uint8Array(zip ?? new ArrayBuffer(0))),
    );
    expect(files).toContain(`${invoice.efactura.uploadIndex}.xml`);
    expect(files).toContain(`semnatura_${invoice.efactura.uploadIndex}.xml`);
  });

  test("rejects an invoice whose XML says RESPINS, with ANAF's errors", async () => {
    const t = setup();
    throughSimulator(t);
    const deviz = await issued(t, "Test: RESPINS");
    const { firm, invoiceId } = deviz;
    await connectToSimulator(t, deviz);
    await firm.as.mutation(api.efactura.send.send, { invoiceId });
    await runScheduled(t);
    const invoice = await firm.as.query(api.invoices.invoices.get, {
      invoiceId,
    });
    expect(invoice.efactura.status).toBe("rejected");
    expect(invoice.efactura.errors?.[0]).toContain("BR-RO-SIM");
  });

  test("an invoice uploaded in SPV by hand is found by its number and date", async () => {
    const t = setup();
    const paths = throughSimulator(t);
    const deviz = await issued(t);
    const { firm, organizationId, invoiceId } = deviz;
    const { xml } = await firm.as.query(api.invoices.xml.forInvoice, {
      invoiceId,
    });
    // Uploaded by hand, as the firm did before it connected.
    const token = (await (
      await fetch(`${CONVEX_SITE}/anaf-sim/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: "SIM-by-hand",
          client_id: "devize-simulator",
          client_secret: "devize-simulator",
        }).toString(),
      })
    ).json()) as { access_token: string };
    const uploadAnswer = await (
      await fetch(
        `${CONVEX_SITE}/anaf-sim/FCTEL/rest/upload?standard=UBL&cif=2816464`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token.access_token}` },
          body: xml,
        },
      )
    ).text();
    expect(uploadAnswer).toContain('ExecutionStatus="0"');
    await later(t, 60_000);

    await connectToSimulator(t, deviz);
    expect(paths).toContain("/anaf-sim/FCTEL/rest/descarcare");
    const invoice = await firm.as.query(api.invoices.invoices.get, {
      invoiceId,
    });
    expect(invoice.efactura).toMatchObject({
      status: "accepted",
      environment: "simulator",
    });
    const sent = await firm.as.query(api.efactura.send.forInvoice, {
      invoiceId,
    });
    expect(sent.uploads[0]).toMatchObject({
      source: "spv",
      status: "accepted",
      hasResponse: true,
    });
    // A search asked for again right away waits its turn.
    await expect(
      firm.as.mutation(api.efactura.sync.syncNow, { organizationId }),
    ).rejects.toThrow();
  });

  test("answers nothing unless it is turned on", async () => {
    const t = setup();
    delete process.env.ANAF_SIMULATOR;
    const response = await t.fetch(
      "/anaf-sim/oauth/authorize?client_id=devize-simulator",
    );
    expect(response.status).toBe(404);
    const upload = await t.fetch("/anaf-sim/FCTEL/rest/upload", {
      method: "POST",
      body: "<Invoice/>",
    });
    expect(upload.status).toBe(404);
  });
});
