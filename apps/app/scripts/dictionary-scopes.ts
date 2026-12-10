import { resolve } from "node:path";
import { type Plugin, runnerImport } from "vite";
import { defaultLocale, type Locale, locales } from "../src/locales/locale.ts";

const LOADERS = "virtual:dictionary-scopes";
const SCOPE = "virtual:dictionary/";
const REGISTRY = resolve(import.meta.dirname, "../src/locales/registry.ts");
const DEFINITION = resolve(import.meta.dirname, "../src/locales/client.ts");
const dictionaryFile = (locale: Locale) =>
  resolve(import.meta.dirname, `../src/locales/${locale}.ts`);

// `useScopedI18n(` and what follows it: a written-out scope, or anything else.
const READ = /\buseScopedI18n\(\s*(?:(["'])([A-Za-z0-9]+)[."']|)/g;

/**
 * The top-level scopes a module reads with useScopedI18n("scope…"). Throws
 * for a scope that isn't written out, which the build couldn't ship.
 */
export function scopesRead(code: string, file: string): string[] {
  const scopes = new Set<string>();
  for (const match of code.matchAll(READ)) {
    const scope = match[2];
    if (!scope) {
      throw new Error(
        `${file}: useScopedI18n needs its scope written out, such as useScopedI18n("login"), so the build can ship that scope's texts with the code.`,
      );
    }
    scopes.add(scope);
  }
  return [...scopes].sort();
}

/**
 * Ships each page's texts with its code rather than a whole dictionary with
 * every page (ADR 0056). A module that reads useScopedI18n("estimate…") gets
 * an import of the Romanian "estimate" scope, which the bundler puts in the
 * same chunk as the code, or in a shared one. Other languages load a scope
 * the first time a page reads it (src/locales/client.ts).
 */
export function dictionaryScopes(): Plugin {
  let dictionaries: Record<Locale, Record<string, unknown>> | undefined;
  let serving = false;

  async function load() {
    const entries = await Promise.all(
      locales.map(async (locale) => {
        const { module } = await runnerImport<{
          default: Record<string, unknown>;
        }>(dictionaryFile(locale), { configFile: false, logLevel: "error" });
        return [locale, module.default] as const;
      }),
    );
    dictionaries = Object.fromEntries(entries) as Record<
      Locale,
      Record<string, unknown>
    >;
  }

  return {
    name: "devize:dictionary-scopes",
    enforce: "pre",
    configureServer() {
      serving = true;
    },
    async buildStart() {
      await load();
    },
    resolveId(id) {
      return id === LOADERS || id.startsWith(SCOPE) ? `\0${id}` : undefined;
    },
    load(id) {
      if (!id.startsWith("\0")) {
        return undefined;
      }
      const name = id.slice(1);
      if (!dictionaries) {
        throw new Error("The dictionaries haven't loaded");
      }
      if (name === LOADERS) {
        // Romanian ships with the code that reads it, so only the other
        // languages load on demand.
        const byLocale = locales.map((locale) => {
          if (locale === defaultLocale) {
            return `${locale}: {}`;
          }
          const scopes = Object.keys(dictionaries?.[locale] ?? {}).map(
            (scope) =>
              `${JSON.stringify(scope)}: () => import(${JSON.stringify(`${SCOPE}${locale}/${scope}`)})`,
          );
          return `${locale}: {${scopes.join(",")}}`;
        });
        return `export const scopeLoaders = {${byLocale.join(",")}};`;
      }
      if (name.startsWith(SCOPE)) {
        const [locale, scope] = name.slice(SCOPE.length).split("/") as [
          Locale,
          string,
        ];
        const register = `import { registerScope } from ${JSON.stringify(REGISTRY)};`;
        // While serving, the texts come from the dictionary file itself, so
        // editing it reloads the page.
        if (serving) {
          return `${register}import dictionary from ${JSON.stringify(dictionaryFile(locale))};registerScope(${JSON.stringify(locale)}, ${JSON.stringify(scope)}, dictionary[${JSON.stringify(scope)}]);`;
        }
        const value = dictionaries[locale]?.[scope];
        if (value === undefined) {
          throw new Error(`The ${locale} dictionary has no scope "${scope}"`);
        }
        return `${register}registerScope(${JSON.stringify(locale)}, ${JSON.stringify(scope)}, ${JSON.stringify(value)});`;
      }
      return undefined;
    },
    transform(code, id) {
      const file = id.split("?", 1)[0] ?? id;
      if (
        file.includes("/node_modules/") ||
        file === DEFINITION ||
        !/\.tsx?$/.test(file) ||
        !code.includes("useScopedI18n(")
      ) {
        return undefined;
      }
      const imports = scopesRead(code, file).map(
        (scope) =>
          `import ${JSON.stringify(`${SCOPE}${defaultLocale}/${scope}`)};`,
      );
      return { code: `${imports.join("")}${code}`, map: null };
    },
  };
}
