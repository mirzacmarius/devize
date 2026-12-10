import type { Locale } from "./locale";

/** One scope of a dictionary, as its keys read in full: "login.title" → "…". */
export type ScopeTable = Readonly<Record<string, string>>;

type Nested = { readonly [key: string]: string | Nested };

// Each scope's table grows as the modules that read its texts load
// (registerTexts).
const tables = new Map<string, Record<string, string>>();
const loading = new Map<string, Promise<void>>();

const id = (locale: Locale, scope: string) => `${locale}:${scope}`;

/** { title: "…", form: { name: "…" } } under "login" → { "login.title": "…", "login.form.name": "…" }. */
function flatten(
  value: Nested,
  prefix: string,
  into: Record<string, string>,
): Record<string, string> {
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") {
      into[`${prefix}.${key}`] = entry;
    } else {
      flatten(entry, `${prefix}.${key}`, into);
    }
  }
  return into;
}

/**
 * Keeps one scope of a language's dictionary. The build puts each Romanian
 * scope beside the code that reads it and registers it as that code loads
 * (scripts/dictionary-scopes.ts), so a page carries only its own texts.
 */
export function registerScope(locale: Locale, scope: string, value: Nested) {
  addTexts(locale, scope, flatten(value, scope, {}));
}

/**
 * Adds some texts of a scope, keyed from it: "estimate" with
 * { "checks.score": "…" } for "estimate.checks.score". A Romanian build
 * starts each module by adding the texts it reads (scripts/dictionary-scopes.ts),
 * so they join their scope's table as the module loads, and a `t` made
 * earlier finds them too.
 */
export function registerTexts(
  locale: Locale,
  scope: string,
  texts: Readonly<Record<string, string>>,
) {
  const flat: Record<string, string> = {};
  for (const [key, text] of Object.entries(texts)) {
    flat[`${scope}.${key}`] = text;
  }
  addTexts(locale, scope, flat);
}

function addTexts(
  locale: Locale,
  scope: string,
  texts: Record<string, string>,
) {
  const table = tables.get(id(locale, scope));
  if (table) {
    Object.assign(table, texts);
  } else {
    tables.set(id(locale, scope), texts);
  }
}

/** The scope's texts, or undefined until they have loaded. */
export function scopeTable(
  locale: Locale,
  scope: string,
): ScopeTable | undefined {
  return tables.get(id(locale, scope));
}

/**
 * Loads a scope the page's code didn't bring: English ones, which load only
 * for someone who picked English. `load` imports its module, which registers
 * it. The same promise comes back until it settles, as `use()` needs.
 */
export function loadScope(
  locale: Locale,
  scope: string,
  load: () => Promise<unknown>,
): Promise<void> {
  const key = id(locale, scope);
  let promise = loading.get(key);
  if (!promise) {
    promise = load().then(
      () => undefined,
      (error: unknown) => {
        // A failed load (a dropped connection) can be tried again.
        loading.delete(key);
        throw error;
      },
    );
    loading.set(key, promise);
  }
  return promise;
}
