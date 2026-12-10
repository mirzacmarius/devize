import type { Infer } from "convex/values";
import { env } from "../_generated/server";
import type { efacturaEnvironment } from "./validators";

// Where Devize talks to ANAF, and with which application. The application
// (ANAF_CLIENT_ID, ANAF_CLIENT_SECRET) is registered once, by Devize, in
// SPV → "Editare profil Oauth", with the pages ANAF may send people back to
// (`callbackUrl`); each firm then authorizes Devize with the qualified
// certificate of one of its people. ANAF_SIMULATOR=on adds a simulator on
// the deployment itself (simulator.ts), to go the whole way without either.

export type Environment = Infer<typeof efacturaEnvironment>;

export const ANAF_AUTHORIZE_URL =
  "https://logincert.anaf.ro/anaf-oauth2/v1/authorize";
export const ANAF_TOKEN_URL = "https://logincert.anaf.ro/anaf-oauth2/v1/token";
const ANAF_API = "https://api.anaf.ro";

// The simulator's application: it accepts no other.
export const SIMULATOR_CLIENT = {
  clientId: "devize-simulator",
  clientSecret: "devize-simulator",
};

/** The path ANAF sends people back to, under an origin of the app. */
export const CALLBACK_PATH = "/settings/billing";

/** Devize's ANAF application, when the deployment has one. */
export function anafApp(): { clientId: string; clientSecret: string } | null {
  const clientId = env.ANAF_CLIENT_ID?.trim();
  const clientSecret = env.ANAF_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function simulatorOn(): boolean {
  return env.ANAF_SIMULATOR?.trim().toLowerCase() === "on";
}

/**
 * Where a firm may send from this deployment: ANAF's real and test systems
 * once Devize has an ANAF application, and the simulator when it is on.
 */
export function availableEnvironments(): Environment[] {
  const available: Environment[] = [];
  if (anafApp()) {
    available.push("prod", "test");
  }
  if (simulatorOn()) {
    available.push("simulator");
  }
  return available;
}

/** The application that speaks for Devize in an environment. */
export function clientFor(
  environment: Environment,
): { clientId: string; clientSecret: string } | null {
  if (environment === "simulator") {
    return simulatorOn() ? SIMULATOR_CLIENT : null;
  }
  return anafApp();
}

/** The deployment's own address for HTTP routes, such as the simulator's. */
export function siteUrl(): string {
  const site = (env.CONVEX_SITE_URL ?? "").replace(/\/+$/, "");
  if (!site) {
    throw new Error("CONVEX_SITE_URL is not set.");
  }
  return site;
}

export const SIMULATOR_PATH = "/anaf-sim";

/** The addresses of ANAF's sign-in and e-Factura API in an environment. */
export function endpoints(environment: Environment): {
  authorize: string;
  token: string;
  api: string;
} {
  if (environment === "simulator") {
    const base = `${siteUrl()}${SIMULATOR_PATH}`;
    return {
      authorize: `${base}/oauth/authorize`,
      token: `${base}/oauth/token`,
      api: `${base}/FCTEL/rest`,
    };
  }
  return {
    authorize: ANAF_AUTHORIZE_URL,
    token: ANAF_TOKEN_URL,
    api: `${ANAF_API}/${environment}/FCTEL/rest`,
  };
}
