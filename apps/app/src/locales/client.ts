import { scopeLoaders } from "virtual:dictionary-scopes";
import type {
  BaseLocale,
  CreateParams,
  FlattenLocale,
  LocaleKeys,
  LocaleValue,
  Params,
  ParamsObject,
  ScopedValue,
  Scopes,
} from "international-types";
import {
  createContext,
  createElement,
  type ReactNode,
  use,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { defaultLocale, isLocale, type Locale } from "./locale";
import { loadScope, type ScopeTable, scopeTable } from "./registry";
import type ro from "./ro";
import { createT } from "./translate";

type Flat = FlattenLocale<typeof ro>;
type ReactParamsObject<Value extends LocaleValue> = Record<
  Params<Value>[number],
  LocaleValue | ReactNode
>;

/** What `useScopedI18n(scope)` returns: texts by key, with their {params}. */
type ScopedT<L extends BaseLocale, Scope extends Scopes<L> | undefined> = {
  <
    Key extends LocaleKeys<L, Scope>,
    Value extends LocaleValue = ScopedValue<L, Scope, Key>,
  >(
    key: Key,
    ...params: CreateParams<ParamsObject<Value>, L, Scope, Key, Value>
  ): string;
  <
    Key extends LocaleKeys<L, Scope>,
    Value extends LocaleValue = ScopedValue<L, Scope, Key>,
  >(
    key: Key,
    ...params: CreateParams<ReactParamsObject<Value>, L, Scope, Key, Value>
  ): ReactNode;
};

const STORAGE_KEY = "devize.locale";

const LocaleContext = createContext<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
} | null>(null);

/** The language picked in the language menu on this device, else Romanian. */
export function storedLocale(): Locale {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLocale(value) ? value : defaultLocale;
  } catch {
    return defaultLocale;
  }
}

/** Gives the app its language, kept on the device when someone changes it. */
export function LocaleProvider({
  initial,
  children,
}: {
  initial: Locale;
  children: ReactNode;
}) {
  const [locale, setLocale] = useState(initial);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const change = useCallback((next: Locale) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Private windows may refuse; the choice then lasts this visit.
    }
    setLocale(next);
  }, []);
  const value = useMemo(
    () => ({ locale, setLocale: change }),
    [locale, change],
  );
  return createElement(LocaleContext.Provider, { value }, children);
}

function useLocaleContext() {
  const value = useContext(LocaleContext);
  if (!value) {
    throw new Error("The translation hooks need a LocaleProvider above them");
  }
  return value;
}

export function useCurrentLocale(): Locale {
  return useLocaleContext().locale;
}

export function useChangeLocale(): (locale: Locale) => void {
  return useLocaleContext().setLocale;
}

/**
 * A scope's texts in the current language. Romanian scopes arrive with the
 * code that reads them; any other waits here (Suspense) the first time.
 */
function useScopeTable(locale: Locale, scope: string): ScopeTable {
  const table = scopeTable(locale, scope);
  if (table) {
    return table;
  }
  const load = scopeLoaders[locale][scope];
  if (!load) {
    // Romanian scopes are imported by the code that reads them
    // (scripts/dictionary-scopes.ts); a missing one is a build problem.
    throw new Error(`The ${locale} dictionary has no scope "${scope}" here`);
  }
  use(loadScope(locale, scope, load));
  // Registered by the module that just loaded.
  return scopeTable(locale, scope) ?? {};
}

/**
 * Texts under `scope`, such as useScopedI18n("login")("title"). The scope is
 * always written out: the build finds it there to ship its texts with the
 * code (scripts/dictionary-scopes.ts).
 */
export function useScopedI18n<Scope extends Scopes<Flat>>(
  scope: Scope,
): ScopedT<Flat, Scope> {
  const locale = useCurrentLocale();
  const table = useScopeTable(locale, scope.split(".", 1)[0] ?? scope);
  return useMemo(
    () => createT(locale, table, scope) as ScopedT<Flat, Scope>,
    [locale, table, scope],
  );
}
