import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import { api, internal } from "../_generated/api";
import { firmOwner, setup, signIn } from "../test.helper";
import {
  anafEnv,
  CALLBACK,
  clearAnafEnv,
  connect,
  fakeAnaf,
  SITE,
  tokens,
} from "./test.helper";

const realFetch = globalThis.fetch;
const DAY = 86_400_000;

beforeEach(() => {
  anafEnv();
});

afterEach(() => {
  globalThis.fetch = realFetch;
  clearAnafEnv();
  setSystemTime();
});

async function firmWithCui(t: ReturnType<typeof setup>) {
  const owner = await firmOwner(t, "Ana");
  await owner.as.mutation(api.accounts.organizations.update, {
    organizationId: owner.organizationId,
    cui: "RO2816464",
  });
  return owner;
}

describe("connecting a firm to SPV", () => {
  test("sends the owner to ANAF's sign-in with a state only they can bring back", async () => {
    const t = setup();
    const ana = await firmWithCui(t);
    const address = await ana.as.mutation(api.efactura.connection.start, {
      organizationId: ana.organizationId,
      environment: "prod",
      origin: `${SITE}/settings/billing?x=1`,
    });
    const url = new URL(address);
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://logincert.anaf.ro/anaf-oauth2/v1/authorize",
    );
    expect(url.searchParams.get("client_id")).toBe("devize-client");
    expect(url.searchParams.get("redirect_uri")).toBe(CALLBACK);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("token_content_type")).toBe("jwt");
    const state = url.searchParams.get("state") ?? "";
    expect(state).toHaveLength(48);

    // Someone else, even a colleague, brings nothing back with it.
    const mallory = await signIn(t, { name: "Mallory" });
    const calls = fakeAnaf({ token: () => tokens() });
    expect(
      await mallory.as.action(api.efactura.connection.finish, {
        state,
        code: "stolen",
      }),
    ).toEqual({ outcome: "stale" });
    expect(calls).toHaveLength(0);
    // Nor can they spend it: Ana still can, once.
    const finish = () =>
      ana.as.action(api.efactura.connection.finish, { state, code: "code" });
    expect(await finish()).toEqual({
      outcome: "connected",
      environment: "prod",
    });
    expect(await finish()).toEqual({ outcome: "stale" });
  });

  test("ANAF's callback passes the code on to the billing settings it started from", async () => {
    const t = setup();
    const ana = await firmWithCui(t);
    process.env.AUTH_REDIRECT_ORIGINS = "https://devize-app.example.dev";
    const address = await ana.as.mutation(api.efactura.connection.start, {
      organizationId: ana.organizationId,
      environment: "prod",
      origin: "https://devize-app.example.dev",
    });
    const state = new URL(address).searchParams.get("state") ?? "";
    const back = async (query: string) => {
      const response = await t.fetch(`/efactura/callback?${query}`);
      expect(response.status).toBe(302);
      expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
      return new URL(response.headers.get("Location") ?? "");
    };

    const given = await back(`code=abc&state=${state}`);
    expect(`${given.origin}${given.pathname}`).toBe(
      "https://devize-app.example.dev/settings/billing",
    );
    // Not as `code`, which the app's own sign-in would take.
    expect([...given.searchParams.keys()]).toEqual(["anaf_state", "anaf_code"]);
    expect(given.searchParams.get("anaf_code")).toBe("abc");
    expect(given.searchParams.get("anaf_state")).toBe(state);

    const refused = await back(`error=access_denied&state=${state}`);
    expect(refused.searchParams.get("anaf_error")).toBe("access_denied");

    // An unknown or old state goes to SITE_URL, and says so.
    const unknown = await back("code=abc&state=nope");
    expect(`${unknown.origin}${unknown.pathname}`).toBe(
      `${SITE}/settings/billing`,
    );
    expect(unknown.searchParams.get("anaf_error")).toBe("stale");
    expect(unknown.searchParams.has("anaf_code")).toBe(false);
    delete process.env.AUTH_REDIRECT_ORIGINS;
  });

  test("refuses members, firms without CUI, other sites and missing applications", async () => {
    const t = setup();
    const ana = await firmOwner(t, "Ana");
    const start = (origin = SITE, environment: "prod" | "simulator" = "prod") =>
      ana.as.mutation(api.efactura.connection.start, {
        organizationId: ana.organizationId,
        environment,
        origin,
      });
    await expect(start()).rejects.toThrow(/cui/);
    await ana.as.mutation(api.accounts.organizations.update, {
      organizationId: ana.organizationId,
      cui: "RO2816464",
    });
    await expect(start("https://evil.example")).rejects.toThrow(/origin/);
    await expect(start(SITE, "simulator")).rejects.toThrow(
      /efacturaEnvironment/,
    );
    delete process.env.ANAF_CLIENT_SECRET;
    await expect(start()).rejects.toThrow(/efacturaEnvironment/);
  });

  test("keeps the tokens encrypted, checks the CUI and tells the page nothing secret", async () => {
    setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const t = setup();
    const ana = await firmWithCui(t);
    const { result } = await connect(ana, ana.organizationId);
    expect(result).toEqual({ outcome: "connected", environment: "prod" });
    const stored = await t.run(async (ctx) =>
      ctx.db.query("efacturaConnections").collect(),
    );
    expect(stored).toHaveLength(1);
    const connection = stored[0];
    expect(connection?.accessToken).toStartWith("v1.");
    expect(connection?.redirectUri).toBe(CALLBACK);

    // The code went to ANAF with the application and the same callback.
    const calls = fakeAnaf({
      listaMesajePaginatieFactura: () =>
        Response.json({ eroare: "Nu exista mesaje in intervalul selectat" }),
    });
    await t.finishAllScheduledFunctions(() => {});
    const list = calls.find((call) =>
      call.url.pathname.endsWith("listaMesajePaginatieFactura"),
    );
    expect(list?.url.searchParams.get("cif")).toBe("2816464");
    expect(list?.authorization).toStartWith("Bearer eyJ");
    // The token ANAF sent is stored only encrypted. (Checking for "eyJ"
    // alone failed about once in 2,000 runs: random ciphertext has it too.)
    const token = list?.authorization?.slice("Bearer ".length) ?? "";
    expect(token.length).toBeGreaterThan(40);
    expect(JSON.stringify(stored)).not.toContain(token);

    const seen = await ana.as.query(api.efactura.connection.get, {
      organizationId: ana.organizationId,
    });
    expect(seen.connection).toMatchObject({
      environment: "prod",
      status: "active",
      connectedBy: "Ana",
      connectedByYou: true,
    });
    expect(JSON.stringify(seen)).not.toContain("v1.");
    expect(seen.available).toEqual(["prod", "test"]);
  });

  test("the token request names the application, the code and the callback", async () => {
    const t = setup();
    const ana = await firmWithCui(t);
    const address = await ana.as.mutation(api.efactura.connection.start, {
      organizationId: ana.organizationId,
      environment: "test",
      origin: SITE,
    });
    const calls = fakeAnaf({ token: () => tokens() });
    await ana.as.action(api.efactura.connection.finish, {
      state: new URL(address).searchParams.get("state") ?? "",
      code: "the-code",
    });
    const form = new URLSearchParams(calls[0]?.body);
    expect(Object.fromEntries(form)).toEqual({
      grant_type: "authorization_code",
      code: "the-code",
      redirect_uri: CALLBACK,
      token_content_type: "jwt",
      client_id: "devize-client",
      client_secret: "devize-secret",
    });
  });

  test("a certificate without rights over the CUI is told, and asked again on demand", async () => {
    const t = setup();
    const ana = await firmWithCui(t);
    await connect(ana, ana.organizationId);
    fakeAnaf({
      listaMesajePaginatieFactura: () =>
        Response.json({
          eroare: "Nu aveti drept de interogare pentru CIF=2816464",
        }),
    });
    await t.finishAllScheduledFunctions(() => {});
    const seen = await ana.as.query(api.efactura.connection.get, {
      organizationId: ana.organizationId,
    });
    expect(seen.connection?.status).toBe("no_access");
    expect(seen.connection?.problem).toContain("drept");

    fakeAnaf({
      listaMesajePaginatieFactura: () =>
        Response.json({ eroare: "Nu exista mesaje in intervalul selectat" }),
    });
    await ana.as.mutation(api.efactura.connection.recheck, {
      organizationId: ana.organizationId,
    });
    await t.finishAllScheduledFunctions(() => {});
    const again = await ana.as.query(api.efactura.connection.get, {
      organizationId: ana.organizationId,
    });
    expect(again.connection?.status).toBe("active");
  });

  test("tokens are renewed before they run out, and a refused renewal asks to connect again", async () => {
    setSystemTime(new Date("2026-12-10T10:00:00Z"));
    const t = setup();
    const ana = await firmWithCui(t);
    await connect(ana, ana.organizationId);
    fakeAnaf({
      listaMesajePaginatieFactura: () =>
        Response.json({ eroare: "Nu exista mesaje in intervalul selectat" }),
    });
    await t.finishAllScheduledFunctions(() => {});

    // 85 days on, the access token has 5 left: the night's run renews it.
    setSystemTime(new Date(Date.parse("2026-12-10T10:00:00Z") + 85 * DAY));
    const calls = fakeAnaf({ token: () => tokens("2") });
    await t.mutation(internal.efactura.connection.refreshDue, {});
    await t.finishAllScheduledFunctions(() => {});
    const form = new URLSearchParams(calls[0]?.body);
    expect(form.get("grant_type")).toBe("refresh_token");
    expect(form.get("redirect_uri")).toBe(CALLBACK);
    const renewed = await ana.as.query(api.efactura.connection.get, {
      organizationId: ana.organizationId,
    });
    expect(renewed.connection?.accessExpiresAt).toBeGreaterThan(
      Date.now() + 80 * DAY,
    );

    setSystemTime(new Date(Date.parse("2026-12-10T10:00:00Z") + 170 * DAY));
    fakeAnaf({
      token: () =>
        Response.json(
          { error: "invalid_grant", error_description: "Token revocat" },
          { status: 400 },
        ),
    });
    await t.mutation(internal.efactura.connection.refreshDue, {});
    await t.finishAllScheduledFunctions(() => {});
    const refused = await ana.as.query(api.efactura.connection.get, {
      organizationId: ana.organizationId,
    });
    expect(refused.connection?.status).toBe("expired");
    expect(refused.connection?.problem).toBe("Token revocat");
  });

  test("goes when the member who connected leaves the firm, or disconnects it", async () => {
    const t = setup();
    const ana = await firmWithCui(t);
    const bogdan = await signIn(t, { name: "Bogdan" });
    await t.run(async (ctx) => {
      await ctx.db.insert("memberships", {
        organizationId: ana.organizationId,
        userId: bogdan.userId,
        role: "admin",
        lastActiveAt: Date.now(),
      });
    });
    await connect(bogdan, ana.organizationId);
    const count = () =>
      t.run(
        async (ctx) =>
          (await ctx.db.query("efacturaConnections").collect()).length,
      );
    expect(await count()).toBe(1);
    await ana.as.mutation(api.accounts.organizations.removeMember, {
      organizationId: ana.organizationId,
      userId: bogdan.userId,
    });
    expect(await count()).toBe(0);

    await connect(ana, ana.organizationId);
    expect(await count()).toBe(1);
    await ana.as.mutation(api.efactura.connection.disconnect, {
      organizationId: ana.organizationId,
    });
    expect(await count()).toBe(0);
  });
});
