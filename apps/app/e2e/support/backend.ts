import { randomInt, randomUUID } from "node:crypto";
import { api } from "@devize/backend/convex/_generated/api.js";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { TERMS_VERSION } from "@devize/backend/convex/accounts/terms.ts";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { sessionHintCookie } from "../../src/lib/session-hint.ts";

/** Convex Auth's own mutation, which only an admin may call from outside. */
const authStore = makeFunctionReference<"mutation">("auth:store");
/** Internal, like auth:store: nobody can call it from the app. */
const grantSuperAdmin = makeFunctionReference<"mutation">(
  "admin:grantSuperAdmin",
);

/** The addresses run.ts passes on. */
export function environment() {
  const baseURL = process.env.E2E_BASE_URL;
  const convexUrl = process.env.E2E_CONVEX_URL;
  const adminKey = process.env.E2E_CONVEX_ADMIN_KEY;
  if (!baseURL || !convexUrl || !adminKey) {
    throw new Error(
      "Run the end-to-end tests with `bun run e2e` in apps/app: it starts the backend and the app they need.",
    );
  }
  return { baseURL, convexUrl, adminKey };
}

export type Tokens = { token: string; refreshToken: string };

/** Someone with an account, and a Convex client signed in as them. */
export type Person = {
  userId: Id<"users">;
  email: string;
  username: string;
  /** Calls the app's public functions as this person. */
  client: ConvexHttpClient;
  /** Their firm, when the test asked for one. */
  firmId?: Id<"organizations">;
  firmName?: string;
};

/** What a test does to the backend directly, around what it does in the page. */
export class Backend {
  readonly url: string;
  private readonly admin: ConvexHttpClient;

  constructor() {
    const { convexUrl, adminKey } = environment();
    this.url = convexUrl;
    this.admin = new ConvexHttpClient(convexUrl, { logger: false });
    // An admin key may call internal functions, as `convex run` does.
    (this.admin as unknown as { setAdminAuth(key: string): void }).setAdminAuth(
      adminKey,
    );
  }

  /** A new address nobody used, on a domain that receives no mail. */
  static newEmail(): string {
    return `e2e-${randomUUID().slice(0, 12)}@example.com`;
  }

  /**
   * An account for `email`, as asking for a sign-in code makes one: the
   * email-code provider's account, linked by email.
   */
  async createAccount(
    email: string,
  ): Promise<{ userId: Id<"users">; accountId: string }> {
    const result = (await this.admin.mutation(authStore, {
      args: {
        type: "createAccountFromCredentials",
        provider: "email-code",
        account: { id: email },
        profile: { email },
        shouldLinkViaEmail: true,
      },
    })) as { user: { _id: Id<"users"> }; account: { _id: string } };
    return { userId: result.user._id, accountId: result.account._id };
  }

  /**
   * A sign-in code for `email` that the test knows, where Convex Auth looks
   * for the one it would have emailed. Random, since codes are found by their
   * hash alone and tests run side by side.
   */
  async plantSignInCode(account: {
    accountId: string;
    email: string;
  }): Promise<string> {
    const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
    await this.admin.mutation(authStore, {
      args: {
        type: "createVerificationCode",
        accountId: account.accountId,
        provider: "email-code-sender",
        email: account.email,
        code,
        expirationTime: Date.now() + 15 * 60 * 1000,
        allowExtraProviders: true,
      },
    });
    return code;
  }

  /**
   * Makes the person a Devize super admin, as `convex run
   * admin:grantSuperAdmin` does. Only for tests about Admin's pages.
   */
  async grantSuperAdmin(email: string): Promise<void> {
    await this.admin.mutation(grantSuperAdmin, { email });
  }

  /** A new session for `userId`. A browser needs a pair of its own. */
  async session(userId: Id<"users">): Promise<Tokens> {
    const result = (await this.admin.mutation(authStore, {
      args: { type: "signIn", userId, generateTokens: true },
    })) as { tokens: Tokens };
    return result.tokens;
  }

  /**
   * Someone signed up: with an account, a username (the first onboarding
   * step) and, unless `firm` is false, a firm that accepted the terms.
   */
  async newPerson(
    options: { username?: boolean; firm?: boolean | string } = {},
  ): Promise<Person> {
    const email = Backend.newEmail();
    const { userId } = await this.createAccount(email);
    const { token } = await this.session(userId);
    const client = new ConvexHttpClient(this.url, { logger: false });
    client.setAuth(token);
    const username = `e2e${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const person: Person = { userId, email, username, client };
    if (options.username !== false) {
      await client.mutation(api.users.updateUsername, { username });
    }
    if (options.firm !== false && options.username !== false) {
      person.firmName =
        typeof options.firm === "string" ? options.firm : "Construct Test SRL";
      person.firmId = await client.mutation(api.accounts.organizations.create, {
        name: person.firmName,
        termsVersion: TERMS_VERSION,
      });
    }
    return person;
  }
}

/** A norm of the person's firm, published: it shows in the catalog's search. */
export async function publishedNorm(
  person: Person,
  norm: {
    code: string;
    title: string;
    unit: string;
    resources: Array<{
      kind: "material" | "labor" | "equipment" | "transport";
      name: string;
      unit: string;
      quantity: number;
      referencePrice: number;
    }>;
  },
): Promise<Id<"norms">> {
  const normId = await person.client.mutation(api.catalog.norms.create, {
    source: "organization",
    organizationId: firmOf(person),
    ...norm,
  });
  await person.client.mutation(api.catalog.norms.publish, { normId });
  return normId;
}

/** A draft Deviz of the person's firm, for a client if given. */
export async function newEstimate(
  person: Person,
  title: string,
  clientId?: Id<"clients">,
): Promise<Id<"estimates">> {
  return await person.client.mutation(api.estimates.estimates.create, {
    organizationId: firmOf(person),
    title,
    clientId,
  });
}

/** A client of the person's firm, as its card in Clienți has it. */
export async function newClient(
  person: Person,
  client: {
    kind: "person" | "company";
    name: string;
    cui?: string;
    address?: string;
    email?: string;
  },
): Promise<Id<"clients">> {
  return await person.client.mutation(api.accounts.clients.create, {
    organizationId: firmOf(person),
    ...client,
  });
}

/**
 * The Deviz's Ofertă, sent and accepted by its client, who signs from the
 * link without an account (offer.e2e.ts goes through those steps in the
 * browser).
 */
export async function acceptedOffer(
  backend: Backend,
  person: Person,
  estimateId: Id<"estimates">,
  offer: { depositPercent?: number; signer: string },
) {
  const { token } = await person.client.mutation(api.offers.offers.create, {
    estimateId,
    depositPercent: offer.depositPercent,
  });
  const client = new ConvexHttpClient(backend.url, { logger: false });
  await client.mutation(api.offers.public.accept, {
    token,
    name: offer.signer,
  });
  return token;
}

/** A line of the Deviz from a norm, priced from the norm's resources. */
export async function addNormItem(
  person: Person,
  estimateId: Id<"estimates">,
  normId: Id<"norms">,
  quantity: number,
) {
  await person.client.mutation(api.estimates.lineItems.addFromNorm, {
    estimateId,
    normId,
    quantity,
  });
}

/** A line of the Deviz with one price per unit, entered as materials. */
export async function addCustomItem(
  person: Person,
  estimateId: Id<"estimates">,
  item: { title: string; unit: string; quantity: number; price: number },
) {
  await person.client.mutation(api.estimates.lineItems.addCustom, {
    estimateId,
    title: item.title,
    unit: item.unit,
    quantity: item.quantity,
    resources: [
      {
        kind: "material",
        name: item.title,
        unit: item.unit,
        quantity: 1,
        unitPrice: item.price,
      },
    ],
  });
}

export function firmOf(person: Person): Id<"organizations"> {
  if (!person.firmId) {
    throw new Error('This person has no firm: use account: "firm".');
  }
  return person.firmId;
}

/**
 * A browser that signed in before: the storage Convex Auth's React client
 * reads the session from (its keys end with the backend's address, letters
 * and digits only), and the cookie that tells the Worker to open the app at
 * "/" (ADR 0057).
 */
export function signedInStorage(
  baseURL: string,
  convexUrl: string,
  tokens: Tokens,
) {
  const namespace = convexUrl.replace(/[^a-zA-Z0-9]/g, "");
  const { hostname } = new URL(baseURL);
  return {
    cookies: [
      {
        name: sessionHintCookie,
        value: "1",
        domain: hostname,
        path: "/",
        expires: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
        httpOnly: false,
        secure: false,
        sameSite: "Lax" as const,
      },
    ],
    origins: [
      {
        origin: new URL(baseURL).origin,
        localStorage: [
          { name: `__convexAuthJWT_${namespace}`, value: tokens.token },
          {
            name: `__convexAuthRefreshToken_${namespace}`,
            value: tokens.refreshToken,
          },
        ],
      },
    ],
  };
}
