import { setSystemTime } from "bun:test";
import { makeFunctionReference } from "convex/server";
import { strToU8, zipSync } from "fflate";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import * as invoicesAnaf from "../invoices/anaf";
import type { TestConvex } from "../test.helper";
import * as connection from "./connection";
import * as send from "./send";
import * as sync from "./sync";

// A made-up ANAF for the e-Factura tests: every request to logincert.anaf.ro
// or api.anaf.ro is answered by the handlers a test gives, and recorded.

export const SITE = "https://app.devize.test";
export const CONVEX_SITE = "https://test-123.convex.site";
export const CALLBACK = `${CONVEX_SITE}/efactura/callback`;

export function anafEnv() {
  process.env.SITE_URL = SITE;
  process.env.ANAF_CLIENT_ID = "devize-client";
  process.env.ANAF_CLIENT_SECRET = "devize-secret";
  process.env.CONVEX_SITE_URL = CONVEX_SITE;
}

export function clearAnafEnv() {
  delete process.env.SITE_URL;
  delete process.env.ANAF_CLIENT_ID;
  delete process.env.ANAF_CLIENT_SECRET;
  delete process.env.ANAF_SIMULATOR;
  delete process.env.CONVEX_SITE_URL;
}

export type Call = {
  url: URL;
  method: string;
  body: string;
  authorization: string | null;
};

type Handler = (call: Call) => Response | Promise<Response>;

/**
 * Answers ANAF's addresses with `handlers`, by the last part of the path
 * ("token", "upload", "stareMesaj", "descarcare",
 * "listaMesajePaginatieFactura"); anything else, as ANAF's public register,
 * finds nothing. Returns the calls made.
 */
export function fakeAnaf(handlers: Partial<Record<string, Handler>>) {
  const calls: Call[] = [];
  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const call: Call = {
      url,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : "",
      authorization: headers.get("Authorization"),
    };
    calls.push(call);
    const name = url.pathname.split("/").at(-1) ?? "";
    const handler = handlers[name];
    if (handler) {
      return await handler(call);
    }
    return Response.json({ found: [], notFound: [] });
  }) as typeof fetch;
  return calls;
}

/** A JWT-shaped token that runs out in `days`. */
export function jwt(days: number, extra: Record<string, unknown> = {}) {
  const encode = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/=+$/, "");
  return `${encode({ alg: "RS512" })}.${encode({
    exp: Math.floor((Date.now() + days * 86_400_000) / 1000),
    ...extra,
  })}.signature`;
}

/** ANAF's answer to a token request. */
export function tokens(label = "1") {
  return Response.json({
    access_token: jwt(90, { label: `access-${label}` }),
    refresh_token: jwt(365, { label: `refresh-${label}` }),
    token_type: "Bearer",
    expires_in: 7_776_000,
  });
}

export function xml(body: string) {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`, {
    headers: { "Content-Type": "application/xml" },
  });
}

export const uploaded = (index: string) =>
  xml(
    `<header xmlns="mfp:anaf:dgti:spv:respUploadFisier:v1" dateResponse="202612101200" ExecutionStatus="0" index_incarcare="${index}"/>`,
  );

export const state = (stare: string, downloadId?: string, errors = "") =>
  xml(
    `<header xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1" stare="${stare}"${downloadId ? ` id_descarcare="${downloadId}"` : ""}>${errors}</header>`,
  );

/** ANAF's .zip for an accepted invoice: the XML and its signature. */
export function acceptedZip(index: string, invoiceXml: string) {
  return new Response(
    zipSync({
      [`${index}.xml`]: strToU8(invoiceXml),
      [`semnatura_${index}.xml`]: strToU8("<Signature/>"),
    }),
    { headers: { "Content-Type": "application/zip" } },
  );
}

/** ANAF's .zip for a rejected invoice: its errors. */
export function rejectedZip(index: string, errors: string[]) {
  const main = `<?xml version="1.0" encoding="UTF-8"?><header xmlns="mfp:anaf:dgti:efactura:mesajEroriFactuta:v1" Index_incarcare="${index}" Cif_emitent="2816464">${errors
    .map((error) => `<Error errorMessage="${error}"/>`)
    .join("")}</header>`;
  return new Response(
    zipSync({
      [`${index}.xml`]: strToU8(main),
      [`semnatura_${index}.xml`]: strToU8("<Signature/>"),
    }),
    { headers: { "Content-Type": "application/zip" } },
  );
}

type Member = {
  userId: Id<"users">;
  as: ReturnType<TestConvex["withIdentity"]>;
};

/**
 * Connects the firm to SPV as its owner would: the sign-in address, then the
 * code ANAF sends back. Leaves the fake answering what `handlers` add.
 */
export async function connect(
  owner: Member,
  organizationId: Id<"organizations">,
  environment: "prod" | "test" = "prod",
) {
  fakeAnaf({ token: () => tokens() });
  const address = await owner.as.mutation(api.efactura.connection.start, {
    organizationId,
    environment,
    origin: SITE,
  });
  const state = new URL(address).searchParams.get("state") ?? "";
  const result = await owner.as.action(api.efactura.connection.finish, {
    state,
    code: "code-from-anaf",
  });
  return { address, state, result };
}

const scheduledModules: Record<string, Record<string, unknown>> = {
  "efactura/connection": connection,
  "efactura/send": send,
  "efactura/sync": sync,
  "invoices/anaf": invoicesAnaf,
};

type Runnable = { isAction?: boolean; isMutation?: boolean };

const pathOf = (name: string) =>
  (name.split(":")[0] ?? "").replace(/\.js$/, "");

/**
 * Runs what is scheduled in the modules above, in time order, moving the
 * clock to each step, until nothing is left that is due by `until` (by
 * default, until nothing is left). Other modules' steps (an offer's expiry)
 * stay where they are.
 * Bun's fake timers also stop the timers convex-test runs scheduled functions
 * on, so here the clock moves with setSystemTime and a step due later is
 * cancelled and run by hand.
 */
export async function runScheduled(
  t: TestConvex,
  until = Number.POSITIVE_INFINITY,
) {
  for (let step = 0; step < 300; step++) {
    await t.finishAllScheduledFunctions(() => {});
    const next = await t.run(async (ctx) => {
      const pending = (
        await ctx.db.system.query("_scheduled_functions").collect()
      )
        .filter(
          (job) =>
            job.state.kind === "pending" &&
            pathOf(job.name) in scheduledModules,
        )
        .sort((a, b) => a.scheduledTime - b.scheduledTime)[0];
      if (pending === undefined || pending.scheduledTime > until) {
        return null;
      }
      await ctx.scheduler.cancel(pending._id);
      return {
        name: pending.name,
        args: pending.args[0] as Record<string, unknown>,
        at: pending.scheduledTime,
      };
    });
    if (next === null) {
      return;
    }
    if (next.at > Date.now()) {
      setSystemTime(new Date(next.at));
    }
    const path = pathOf(next.name);
    const name = next.name.split(":")[1] ?? "default";
    const fn = scheduledModules[path]?.[name] as Runnable | undefined;
    if (fn === undefined) {
      throw new Error(`runScheduled doesn't know ${next.name}`);
    }
    const reference = `${path}:${name}`;
    if (fn.isAction) {
      await t.action(
        makeFunctionReference<"action", Record<string, unknown>>(reference),
        next.args,
      );
    } else {
      await t.mutation(
        makeFunctionReference<"mutation", Record<string, unknown>>(reference),
        next.args,
      );
    }
  }
  throw new Error("runScheduled: the steps keep coming");
}

/** Moves the clock on by `ms` and runs what came due. */
export async function later(t: TestConvex, ms: number) {
  setSystemTime(new Date(Date.now() + ms));
  await runScheduled(t, Date.now());
}
