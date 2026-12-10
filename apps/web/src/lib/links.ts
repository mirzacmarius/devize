import { env } from "@/env";
import { appPaths } from "./app-paths";

/**
 * Where the app is: empty when it shares the site's address (ADR 0057).
 * Safe in client code.
 */
export const appUrl = env.VITE_APP_URL;

export const appLinks = {
  /**
   * "Intră în aplicație": the sign-in page, which sends someone already
   * signed in on to the app. Not "/": there, someone signed out gets this
   * site again.
   */
  enter: `${appUrl}${appPaths.signIn}`,
  /** "Începe gratuit": straight to the sign-in page. */
  start: `${appUrl}${appPaths.signIn}`,
  /** The producers' list in the app, where a Producător claims its profile. */
  producers: `${appUrl}${appPaths.producers}`,
  /** The legal documents, which ship with the app. */
  terms: `${appUrl}${appPaths.terms}`,
  dpa: `${appUrl}${appPaths.dpa}`,
  privacy: `${appUrl}${appPaths.privacy}`,
} as const;
