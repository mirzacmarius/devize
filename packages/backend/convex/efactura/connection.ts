import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import {
  action,
  env,
  httpAction,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "../_generated/server";
import { getMembership, requireMember } from "../lib/access";
import { appError, invalid } from "../lib/errors";
import { appOrigin } from "../lib/redirects";
import { newToken } from "../lib/tokens";
import { exchangeCode, listMessages, refreshTokens } from "./anaf";
import {
  availableEnvironments,
  callbackUrl,
  clientFor,
  type Environment,
  endpoints,
  RETURN_PATH,
} from "./config";
import { seal, unseal } from "./crypto";
import { connectionStatus, efacturaEnvironment } from "./validators";

// A firm's connection to SPV. An owner or admin starts it here; ANAF's
// sign-in asks for their qualified certificate and sends them back to
// `callback`, which passes the code on to the app's billing settings, where
// `finish` trades it for tokens. The `state` binds that code to the member
// who started: a link to ANAF's sign-in sent to someone else's certificate
// holder connects nothing.

// A sign-in at ANAF takes a minute or two with a token in the USB port.
const REQUEST_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// Access tokens last 90 days; they are renewed in their last 10.
const REFRESH_AHEAD_MS = 10 * DAY_MS;
// Within this, a token is renewed before it is used.
const USE_MARGIN_MS = 60 * 60 * 1000;
// One renewal at a time: another waits this long at most.
const REFRESH_LEASE_MS = 2 * 60 * 1000;
const MAX_PROBLEM = 500;

export type Connection = Doc<"efacturaConnections">;

export async function connectionOf(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
): Promise<Connection | null> {
  return await ctx.db
    .query("efacturaConnections")
    .withIndex("by_organizationId", (q) =>
      q.eq("organizationId", organizationId),
    )
    .unique();
}

/** The firm's connection as its pages show it; the tokens never leave. */
export const get = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { userId, membership } = await requireMember(
      ctx,
      args.organizationId,
    );
    const firm = await ctx.db.get("organizations", args.organizationId);
    const connection = await connectionOf(ctx, args.organizationId);
    const person = connection
      ? await ctx.db.get("users", connection.connectedBy)
      : null;
    return {
      available: availableEnvironments(),
      canManage: membership.role !== "member",
      cui: firm?.cui ?? null,
      connection: connection && {
        environment: connection.environment,
        status: connection.status,
        connectedBy: person?.name ?? person?.email ?? null,
        connectedByYou: connection.connectedBy === userId,
        connectedAt: connection.connectedAt,
        accessExpiresAt: connection.accessExpiresAt,
        refreshExpiresAt: connection.refreshExpiresAt,
        problem: connection.problem ?? null,
        checkedAt: connection.checkedAt ?? null,
        syncedAt: connection.syncedAt ?? null,
      },
    };
  },
});

/**
 * Starts connecting the firm: the address of ANAF's sign-in, which sends
 * the member back to `origin`'s billing settings. Owners and admins only:
 * the firm's invoices go to ANAF in the name of their certificate.
 */
export const start = mutation({
  args: {
    organizationId: v.id("organizations"),
    environment: efacturaEnvironment,
    origin: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const { userId } = await requireMember(ctx, args.organizationId, "admin");
    const client = clientFor(args.environment);
    if (!client || !availableEnvironments().includes(args.environment)) {
      throw invalid("efacturaEnvironment");
    }
    const firm = await ctx.db.get("organizations", args.organizationId);
    if (!firm?.cui) {
      throw invalid("cui");
    }
    const origin = appOrigin(args.origin);
    if (!origin) {
      throw invalid("origin");
    }
    const now = Date.now();
    // The member's earlier tries that never came back.
    const stale = await ctx.db
      .query("efacturaAuthRequests")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", now))
      .take(20);
    for (const row of stale) {
      await ctx.db.delete("efacturaAuthRequests", row._id);
    }
    const state = newToken();
    const redirectUri = callbackUrl();
    await ctx.db.insert("efacturaAuthRequests", {
      state,
      organizationId: args.organizationId,
      userId,
      environment: args.environment,
      redirectUri,
      returnTo: `${origin}${RETURN_PATH}`,
      expiresAt: now + REQUEST_MS,
    });
    const query = new URLSearchParams({
      client_id: client.clientId,
      response_type: "code",
      redirect_uri: redirectUri,
      token_content_type: "jwt",
      state,
    });
    return `${endpoints(args.environment).authorize}?${query}`;
  },
});

/** Where the member who started the request `state` names goes back to. */
export const returnAddress = internalQuery({
  args: { state: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const request = await ctx.db
      .query("efacturaAuthRequests")
      .withIndex("by_state", (q) => q.eq("state", args.state))
      .unique();
    return request && request.expiresAt >= Date.now() ? request.returnTo : null;
  },
});

/**
 * ANAF's callback: sends the member on to the billing settings they started
 * from, with ANAF's code as `anaf_code` (and the state as `anaf_state`), or
 * its refusal as `anaf_error`. Nothing is traded here: the page does it, as
 * the member who started, so a code can't connect someone else's firm.
 */
export const callback = httpAction(async (ctx, request) => {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  const returnTo = state
    ? await ctx.runQuery(internal.efactura.connection.returnAddress, { state })
    : null;
  const site = env.SITE_URL?.trim().replace(/\/+$/, "");
  const target = returnTo ?? (site ? `${site}${RETURN_PATH}` : null);
  if (!target) {
    return new Response("Cererea de conectare la SPV a expirat.", {
      status: 400,
    });
  }
  const params = new URLSearchParams(
    returnTo && code
      ? { anaf_state: state, anaf_code: code }
      : {
          anaf_error: returnTo
            ? (url.searchParams.get("error") ?? "access_denied").slice(0, 100)
            : "stale",
        },
  );
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${target}?${params}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
});

/** The request `state` names, spent, if it is the signed-in member's and fresh. */
export const claimRequest = internalMutation({
  args: { state: v.string() },
  returns: v.union(
    v.object({
      organizationId: v.id("organizations"),
      userId: v.id("users"),
      environment: efacturaEnvironment,
      redirectUri: v.string(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    const request = await ctx.db
      .query("efacturaAuthRequests")
      .withIndex("by_state", (q) => q.eq("state", args.state))
      .unique();
    if (!request || !userId || request.userId !== userId) {
      return null;
    }
    await ctx.db.delete("efacturaAuthRequests", request._id);
    if (request.expiresAt < Date.now()) {
      return null;
    }
    const membership = await getMembership(ctx, request.organizationId, userId);
    if (!membership || membership.role === "member") {
      return null;
    }
    return {
      organizationId: request.organizationId,
      userId,
      environment: request.environment,
      redirectUri: request.redirectUri,
    };
  },
});

/** Keeps a firm's new tokens, in place of any connection it had. */
export const store = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    userId: v.id("users"),
    environment: efacturaEnvironment,
    redirectUri: v.string(),
    accessToken: v.string(),
    refreshToken: v.string(),
    accessExpiresAt: v.number(),
    refreshExpiresAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const old = await connectionOf(ctx, args.organizationId);
    if (old) {
      await ctx.db.delete("efacturaConnections", old._id);
    }
    const now = Date.now();
    await ctx.db.insert("efacturaConnections", {
      organizationId: args.organizationId,
      environment: args.environment,
      connectedBy: args.userId,
      connectedAt: now,
      redirectUri: args.redirectUri,
      accessToken: args.accessToken,
      refreshToken: args.refreshToken,
      accessExpiresAt: args.accessExpiresAt,
      refreshExpiresAt: args.refreshExpiresAt,
      status: "active",
    });
    // Whether the certificate may act for the firm's CUI, then the invoices
    // the firm uploaded by hand before (sync.ts).
    await ctx.scheduler.runAfter(0, internal.efactura.connection.verify, {
      organizationId: args.organizationId,
    });
    return null;
  },
});

const finishOutcome = v.union(
  v.literal("connected"),
  // The request was another member's, too old or already used.
  v.literal("stale"),
  // ANAF refused the code.
  v.literal("refused"),
  v.literal("unavailable"),
);

/**
 * Trades the code ANAF sent back for tokens and keeps them, encrypted. The
 * billing page calls it when it opens with ?code=…&state=….
 */
export const finish = action({
  args: { state: v.string(), code: v.string() },
  returns: v.object({
    outcome: finishOutcome,
    environment: v.optional(efacturaEnvironment),
    message: v.optional(v.string()),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    outcome: "connected" | "stale" | "refused" | "unavailable";
    environment?: Environment;
    message?: string;
  }> => {
    const request: {
      organizationId: Id<"organizations">;
      userId: Id<"users">;
      environment: Environment;
      redirectUri: string;
    } | null = await ctx.runMutation(
      internal.efactura.connection.claimRequest,
      { state: args.state },
    );
    if (!request) {
      return { outcome: "stale" as const };
    }
    const tokens = await exchangeCode(
      request.environment,
      args.code,
      request.redirectUri,
    );
    if (tokens.kind === "unavailable") {
      return {
        outcome: "unavailable" as const,
        environment: request.environment,
      };
    }
    if (tokens.kind !== "ok") {
      return {
        outcome: "refused" as const,
        environment: request.environment,
        message: tokens.message.slice(0, MAX_PROBLEM),
      };
    }
    await ctx.runMutation(internal.efactura.connection.store, {
      organizationId: request.organizationId,
      userId: request.userId,
      environment: request.environment,
      redirectUri: request.redirectUri,
      accessToken: await seal(tokens.value.accessToken, request.environment),
      refreshToken: await seal(tokens.value.refreshToken, request.environment),
      accessExpiresAt: tokens.value.accessExpiresAt,
      refreshExpiresAt: tokens.value.refreshExpiresAt,
    });
    return { outcome: "connected" as const, environment: request.environment };
  },
});

/**
 * Disconnects the firm: Devize forgets its tokens. Invoices already at ANAF
 * stay there; one still being sent stops with a note.
 */
export const disconnect = mutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireMember(ctx, args.organizationId, "admin");
    const connection = await connectionOf(ctx, args.organizationId);
    if (connection) {
      await ctx.db.delete("efacturaConnections", connection._id);
    }
    return null;
  },
});

/** The connection's sealed tokens, for the actions that call ANAF. */
export const sealed = internalQuery({
  args: { organizationId: v.id("organizations") },
  returns: v.union(
    v.object({
      connectionId: v.id("efacturaConnections"),
      environment: efacturaEnvironment,
      status: connectionStatus,
      accessToken: v.string(),
      accessExpiresAt: v.number(),
      refreshingUntil: v.optional(v.number()),
      cui: v.union(v.string(), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const connection = await connectionOf(ctx, args.organizationId);
    if (!connection) {
      return null;
    }
    const firm = await ctx.db.get("organizations", args.organizationId);
    return {
      connectionId: connection._id,
      environment: connection.environment,
      status: connection.status,
      accessToken: connection.accessToken,
      accessExpiresAt: connection.accessExpiresAt,
      refreshingUntil: connection.refreshingUntil,
      cui: firm?.cui ?? null,
    };
  },
});

/** Records how the connection stands after ANAF's last answer. */
export const record = internalMutation({
  args: {
    connectionId: v.id("efacturaConnections"),
    status: connectionStatus,
    problem: v.optional(v.string()),
    checked: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const connection = await ctx.db.get(
      "efacturaConnections",
      args.connectionId,
    );
    if (!connection) {
      return null;
    }
    await ctx.db.patch("efacturaConnections", connection._id, {
      status: args.status,
      problem: args.problem?.slice(0, MAX_PROBLEM),
      ...(args.checked ? { checkedAt: Date.now() } : {}),
    });
    return null;
  },
});

/**
 * Takes the renewal of a connection's tokens for one action: the sealed
 * refresh token, or null while another renewal runs.
 */
export const claimRefresh = internalMutation({
  args: { connectionId: v.id("efacturaConnections") },
  returns: v.union(
    v.object({
      environment: efacturaEnvironment,
      refreshToken: v.string(),
      redirectUri: v.string(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const connection = await ctx.db.get(
      "efacturaConnections",
      args.connectionId,
    );
    const now = Date.now();
    if (
      !connection ||
      connection.status === "expired" ||
      (connection.refreshingUntil ?? 0) > now
    ) {
      return null;
    }
    await ctx.db.patch("efacturaConnections", connection._id, {
      refreshingUntil: now + REFRESH_LEASE_MS,
    });
    return {
      environment: connection.environment,
      refreshToken: connection.refreshToken,
      redirectUri: connection.redirectUri,
    };
  },
});

/** Keeps renewed tokens, or ends the renewal without them. */
export const finishRefresh = internalMutation({
  args: {
    connectionId: v.id("efacturaConnections"),
    tokens: v.optional(
      v.object({
        accessToken: v.string(),
        refreshToken: v.string(),
        accessExpiresAt: v.number(),
        refreshExpiresAt: v.number(),
      }),
    ),
    // ANAF refused the refresh token: only connecting again helps.
    refused: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const connection = await ctx.db.get(
      "efacturaConnections",
      args.connectionId,
    );
    if (!connection) {
      return null;
    }
    if (args.tokens) {
      await ctx.db.patch("efacturaConnections", connection._id, {
        ...args.tokens,
        refreshedAt: Date.now(),
        refreshingUntil: undefined,
        // A renewal says nothing of the CUI: keep a refused one refused.
        status: connection.status === "expired" ? "active" : connection.status,
        problem:
          connection.status === "expired" ? undefined : connection.problem,
      });
    } else if (args.refused !== undefined) {
      await ctx.db.patch("efacturaConnections", connection._id, {
        status: "expired",
        problem: args.refused.slice(0, MAX_PROBLEM),
        refreshingUntil: undefined,
      });
    } else {
      await ctx.db.patch("efacturaConnections", connection._id, {
        refreshingUntil: undefined,
      });
    }
    return null;
  },
});

/**
 * Renews a connection's tokens with its refresh token. "busy" while another
 * renewal runs; "unavailable" when ANAF didn't answer, and the old tokens
 * stay for the next try.
 */
export async function renew(
  ctx: ActionCtx,
  connectionId: Id<"efacturaConnections">,
): Promise<"renewed" | "busy" | "refused" | "unavailable"> {
  const claim = await ctx.runMutation(
    internal.efactura.connection.claimRefresh,
    { connectionId },
  );
  if (!claim) {
    return "busy";
  }
  const refreshToken = await unseal(claim.refreshToken, claim.environment);
  if (refreshToken === null) {
    await ctx.runMutation(internal.efactura.connection.finishRefresh, {
      connectionId,
      refused: "key",
    });
    return "refused";
  }
  const result = await refreshTokens(
    claim.environment,
    refreshToken,
    claim.redirectUri,
  );
  if (result.kind === "ok") {
    await ctx.runMutation(internal.efactura.connection.finishRefresh, {
      connectionId,
      tokens: {
        accessToken: await seal(result.value.accessToken, claim.environment),
        refreshToken: await seal(result.value.refreshToken, claim.environment),
        accessExpiresAt: result.value.accessExpiresAt,
        refreshExpiresAt: result.value.refreshExpiresAt,
      },
    });
    return "renewed";
  }
  if (result.kind === "unauthorized" || result.kind === "error") {
    await ctx.runMutation(internal.efactura.connection.finishRefresh, {
      connectionId,
      refused: result.message,
    });
    return "refused";
  }
  await ctx.runMutation(internal.efactura.connection.finishRefresh, {
    connectionId,
  });
  return "unavailable";
}

export type Access =
  | {
      kind: "ok";
      token: string;
      environment: Environment;
      connectionId: Id<"efacturaConnections">;
      cui: string;
    }
  // Not connected, or connected with tokens ANAF refused or no rights.
  | { kind: "not_connected" | "expired" | "no_access"; message?: string }
  // A renewal is under way, or ANAF didn't answer one: try again soon.
  | { kind: "wait" };

/** A usable access token for the firm, renewed first when it runs out soon. */
export async function accessFor(
  ctx: ActionCtx,
  organizationId: Id<"organizations">,
  // For asking SPV again whether the certificate got rights since.
  options: { evenWithoutRights?: boolean } = {},
): Promise<Access> {
  for (let round = 0; round < 2; round++) {
    const connection = await ctx.runQuery(internal.efactura.connection.sealed, {
      organizationId,
    });
    if (!connection) {
      return { kind: "not_connected" };
    }
    if (
      connection.status === "expired" ||
      (connection.status === "no_access" && !options.evenWithoutRights)
    ) {
      return { kind: connection.status };
    }
    if (!connection.cui) {
      return { kind: "no_access", message: "cui" };
    }
    if (connection.accessExpiresAt - USE_MARGIN_MS < Date.now()) {
      if (round > 0) {
        return { kind: "wait" };
      }
      const renewed = await renew(ctx, connection.connectionId);
      if (renewed === "refused") {
        return { kind: "expired" };
      }
      if (renewed !== "renewed") {
        return { kind: "wait" };
      }
      continue;
    }
    const token = await unseal(connection.accessToken, connection.environment);
    if (token === null) {
      // The application's secret changed since: these tokens are lost.
      await ctx.runMutation(internal.efactura.connection.record, {
        connectionId: connection.connectionId,
        status: "expired",
        problem: "key",
      });
      return { kind: "expired" };
    }
    return {
      kind: "ok",
      token,
      environment: connection.environment,
      connectionId: connection.connectionId,
      cui: connection.cui,
    };
  }
  return { kind: "wait" };
}

/**
 * ANAF refused an access token before it ran out: renews it once. True when
 * a new one is there to try.
 */
export async function afterRefusal(
  ctx: ActionCtx,
  connectionId: Id<"efacturaConnections">,
): Promise<boolean> {
  return (await renew(ctx, connectionId)) === "renewed";
}

/**
 * Asks SPV for the firm's messages of the last day: the cheapest question
 * that tells whether the certificate may act for the firm's CUI. Then looks
 * for the invoices sent by hand, once the answer is yes.
 */
export const verify = internalAction({
  args: {
    organizationId: v.id("organizations"),
    // Set once the tokens were renewed after a refusal: no second renewal.
    renewed: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const access = await accessFor(ctx, args.organizationId, {
      evenWithoutRights: true,
    });
    if (access.kind !== "ok") {
      return null;
    }
    const now = Date.now();
    const result = await listMessages(
      access.environment,
      access.token,
      access.cui,
      { start: now - DAY_MS, end: now },
      1,
    );
    if (result.kind === "unauthorized") {
      if (!args.renewed && (await afterRefusal(ctx, access.connectionId))) {
        await ctx.scheduler.runAfter(0, internal.efactura.connection.verify, {
          organizationId: args.organizationId,
          renewed: true,
        });
        return null;
      }
      await ctx.runMutation(internal.efactura.connection.record, {
        connectionId: access.connectionId,
        status: "expired",
        problem: result.message,
        checked: true,
      });
      return null;
    }
    if (result.kind === "no_access") {
      await ctx.runMutation(internal.efactura.connection.record, {
        connectionId: access.connectionId,
        status: "no_access",
        problem: result.message,
        checked: true,
      });
      return null;
    }
    if (result.kind === "ok") {
      await ctx.runMutation(internal.efactura.connection.record, {
        connectionId: access.connectionId,
        status: "active",
        checked: true,
      });
      await ctx.scheduler.runAfter(0, internal.efactura.sync.run, {
        organizationId: args.organizationId,
        days: 60,
      });
    }
    return null;
  },
});

/** Asks SPV again about a connection ANAF refused, from the billing page. */
export const recheck = mutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireMember(ctx, args.organizationId, "admin");
    const connection = await connectionOf(ctx, args.organizationId);
    if (!connection) {
      throw appError("not_found", "efacturaConnection");
    }
    if (connection.status === "expired") {
      throw appError("locked", "efacturaConnection");
    }
    await ctx.scheduler.runAfter(0, internal.efactura.connection.verify, {
      organizationId: args.organizationId,
    });
    return null;
  },
});

/** Every day: renews the tokens that run out within 10 days. */
export const refreshDue = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const due = await ctx.db
      .query("efacturaConnections")
      .withIndex("by_status_and_accessExpiresAt", (q) =>
        q.eq("status", "active").lt("accessExpiresAt", now + REFRESH_AHEAD_MS),
      )
      .take(100);
    for (const [index, connection] of due.entries()) {
      await ctx.scheduler.runAfter(
        index * 1000,
        internal.efactura.connection.refresh,
        { connectionId: connection._id },
      );
    }
    const stale = await ctx.db
      .query("efacturaAuthRequests")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", now))
      .take(200);
    for (const row of stale) {
      await ctx.db.delete("efacturaAuthRequests", row._id);
    }
    return null;
  },
});

export const refresh = internalAction({
  args: { connectionId: v.id("efacturaConnections") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await renew(ctx, args.connectionId);
    return null;
  },
});

/**
 * Forgets the connection a member made for a firm they leave: the tokens act
 * with their certificate, which no longer speaks for the firm.
 */
export async function forgetConnection(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  userId: Id<"users">,
): Promise<void> {
  const connection = await connectionOf(ctx, organizationId);
  if (connection?.connectedBy === userId) {
    await ctx.db.delete("efacturaConnections", connection._id);
  }
}
