import { resolve } from "node:path";
import { type NodePath, parseSync, traverse, types } from "@babel/core";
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
 * What a module reads with its `t`s: the keys of calls such as t("title"),
 * the beginnings of keys built as t(`status.${…}`), and the whole scope of a
 * `t` the module passes on or calls with a computed key. In full, with the
 * scope: "estimate.title", "estimate.status.", "estimate.checks".
 */
export type TextsRead = {
  keys: Set<string>;
  prefixes: Set<string>;
  scopes: Set<string>;
};

/** The texts a module reads, found in its syntax (see TextsRead). */
export function textsRead(code: string, file: string): TextsRead {
  const read: TextsRead = {
    keys: new Set(),
    prefixes: new Set(),
    scopes: new Set(),
  };
  const ast = parseSync(code, {
    filename: file,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ["typescript", "jsx"] },
  });
  if (!ast) {
    throw new Error(`${file}: could not be parsed to find its texts`);
  }
  traverse(ast, {
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      if (!types.isIdentifier(callee, { name: "useScopedI18n" })) {
        return;
      }
      const [first] = args;
      if (!types.isStringLiteral(first)) {
        throw new Error(
          `${file}: useScopedI18n needs its scope written out, such as useScopedI18n("login"), so the build can ship that scope's texts with the code.`,
        );
      }
      const scope = first.value;
      const declarator = path.parentPath;
      const binding =
        declarator?.isVariableDeclarator() &&
        types.isIdentifier(declarator.node.id)
          ? path.scope.getBinding(declarator.node.id.name)
          : undefined;
      if (!binding?.constant) {
        read.scopes.add(scope);
        return;
      }
      for (const reference of binding.referencePaths) {
        if (isHookDependency(reference)) {
          continue;
        }
        const keys = keysOf(reference);
        if (!keys) {
          read.scopes.add(scope);
          continue;
        }
        for (const key of keys) {
          if (key.exact) {
            read.keys.add(`${scope}.${key.text}`);
          } else {
            read.prefixes.add(`${scope}.${key.text}`);
          }
        }
      }
    },
  });
  return read;
}

type Key = { text: string; exact: boolean };

/**
 * The keys a call t("key"), t(`key.${…}`) or t(ok ? "a" : "b") reads, or
 * undefined for any other use of `t`.
 */
function keysOf(reference: NodePath): Key[] | undefined {
  const call = reference.parentPath;
  if (
    !call?.isCallExpression() ||
    call.node.callee !== reference.node ||
    call.node.arguments.length === 0
  ) {
    return undefined;
  }
  return keysIn(call.node.arguments[0]);
}

function keysIn(node: types.Node | undefined): Key[] | undefined {
  if (types.isStringLiteral(node)) {
    return [{ text: node.value, exact: true }];
  }
  if (types.isTemplateLiteral(node)) {
    const text = node.quasis[0]?.value.cooked ?? "";
    if (node.expressions.length === 0) {
      return [{ text, exact: true }];
    }
    return text ? [{ text, exact: false }] : undefined;
  }
  if (types.isConditionalExpression(node)) {
    const consequent = keysIn(node.consequent);
    const alternate = keysIn(node.alternate);
    return consequent && alternate ? [...consequent, ...alternate] : undefined;
  }
  return undefined;
}

/** `t` in the dependencies of useCallback, useMemo or an effect: not a read. */
function isHookDependency(reference: NodePath): boolean {
  const list = reference.parentPath;
  const call = list?.parentPath;
  return Boolean(
    list?.isArrayExpression() &&
      call?.isCallExpression() &&
      call.node.arguments.at(-1) === list.node &&
      types.isIdentifier(call.node.callee) &&
      /^use[A-Z]\w*$/.test(call.node.callee.name),
  );
}

type Flat = Record<string, string>;

/** { title: "…", form: { name: "…" } } under "login" → { "login.title": "…", "login.form.name": "…" }. */
function flatten(value: unknown, prefix: string, into: Flat = {}): Flat {
  if (typeof value === "string") {
    into[prefix] = value;
  } else if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      flatten(entry, `${prefix}.${key}`, into);
    }
  }
  return into;
}

/**
 * The Romanian texts a module reads (see TextsRead), taken from every text
 * there is, by its full key. A key's plural forms ("…#one") come with it.
 */
export function textsNeeded(read: TextsRead, texts: Flat): Flat {
  const needed: Flat = {};
  const starts = [
    ...read.prefixes,
    ...[...read.scopes].map((scope) => `${scope}.`),
  ];
  for (const [key, text] of Object.entries(texts)) {
    const leaf = key.split("#", 1)[0] ?? key;
    if (read.keys.has(leaf) || starts.some((start) => key.startsWith(start))) {
      needed[key] = text;
    }
  }
  return needed;
}

/** The texts by their top-level scope, keyed from there: "login.title" → login: { title }. */
export function byScope(texts: Flat): Map<string, Flat> {
  const scopes = new Map<string, Flat>();
  for (const [key, text] of Object.entries(texts)) {
    const dot = key.indexOf(".");
    const scope = key.slice(0, dot);
    let table = scopes.get(scope);
    if (!table) {
      table = {};
      scopes.set(scope, table);
    }
    table[key.slice(dot + 1)] = text;
  }
  return scopes;
}

/**
 * Ships each page's texts with its code rather than a whole dictionary with
 * every page (ADR 0056). A module that reads t("checks.score") from
 * useScopedI18n("estimate") starts by registering the Romanian texts it
 * reads (textsRead), so they travel in the module's own chunk. Other
 * languages load a whole scope the first time a page reads it
 * (src/locales/client.ts).
 */
export function dictionaryScopes(): Plugin {
  let dictionaries: Record<Locale, Record<string, unknown>> | undefined;
  // Every Romanian text, by its full key.
  let romanian: Flat = {};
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
    romanian = Object.entries(dictionaries[defaultLocale] ?? {}).reduce<Flat>(
      (into, [scope, value]) => flatten(value, scope, into),
      {},
    );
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
      // While serving, a module brings its whole scopes, which reload with
      // the dictionary file; a build ships only the texts the module reads.
      if (serving) {
        const imports = scopesRead(code, file).map(
          (scope) =>
            `import ${JSON.stringify(`${SCOPE}${defaultLocale}/${scope}`)};`,
        );
        return { code: `${imports.join("")}${code}`, map: null };
      }
      const scopes = byScope(textsNeeded(textsRead(code, file), romanian));
      // A scope the module names gets its table even when no text of it is
      // read here, as useScopedI18n expects one.
      for (const scope of scopesRead(code, file)) {
        if (!scopes.has(scope)) {
          scopes.set(scope, {});
        }
      }
      const register = [...scopes].map(
        ([scope, texts]) =>
          `registerTexts(${JSON.stringify(defaultLocale)}, ${JSON.stringify(scope)}, ${JSON.stringify(texts)});`,
      );
      const imports = `import { registerTexts } from ${JSON.stringify(REGISTRY)};`;
      return { code: `${imports}${register.join("")}${code}`, map: null };
    },
  };
}
