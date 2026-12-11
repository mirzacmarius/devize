/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Convex deployment the app talks to; the build stops without it. */
  readonly VITE_CONVEX_URL: string;
  /** Where error reports go (lib/report-error.ts); unset, nothing is sent. */
  readonly VITE_SENTRY_DSN?: string;
  /** Cloudflare Turnstile's site key for the sign-in page (docs/adr/0055). */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
  /** "production" or "preview" on Cloudflare, "development" otherwise. */
  readonly VITE_DEPLOYMENT: "production" | "preview" | "development";
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Each language's dictionary scopes, to load (scripts/dictionary-scopes.ts). */
declare module "virtual:dictionary-scopes" {
  export const scopeLoaders: Record<
    import("./locales/locale").Locale,
    Record<string, () => Promise<unknown>>
  >;
}

/** One scope of a language's dictionary, which registers it as it loads. */
declare module "virtual:dictionary/*" {}

/** Small modules nearly every page uses, for the entry file (scripts/entry-shared.ts). */
declare module "virtual:entry-shared" {}
