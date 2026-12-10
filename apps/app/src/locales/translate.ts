import { cloneElement, isValidElement, type ReactNode } from "react";
import type { Locale } from "./locale";
import type { ScopeTable } from "./registry";

/**
 * Looks a key up under `scope` and fills its {params}: a key with variants
 * (key#one, key#other…) picks one by `count`, and a React element as a
 * param makes the result a list of nodes rather than a string.
 */
export function createT(locale: Locale, table: ScopeTable, scope: string) {
  const pluralRules = new Intl.PluralRules(locale);
  const isPlural = (key: string) =>
    `${key}#other` in table || `${key}#one` in table;
  return (
    key: string,
    params?: Record<string, unknown>,
  ): string | ReactNode[] => {
    const fullKey = `${scope}.${key}`;
    let value = table[fullKey];
    if (params && "count" in params && isPlural(fullKey)) {
      const count = Number(params.count);
      const form = count === 0 ? "zero" : pluralRules.select(count);
      value = table[`${fullKey}#${form}`] ?? table[`${fullKey}#other`];
    }
    const text = value ?? key;
    if (!params) {
      return text;
    }
    let isString = true;
    const parts = text.split(/({[^}]*})/).map((part, index) => {
      const name = part.match(/^{(.*)}$/)?.[1];
      if (name === undefined) {
        return part;
      }
      const param = params[name];
      if (isValidElement(param)) {
        isString = false;
        // eslint-disable-next-line react/no-array-index-key -- a text's parts never reorder; the index only tells two uses of one {param} apart.
        return cloneElement(param, { key: `${name}-${index}` });
      }
      return param as ReactNode;
    });
    return isString ? parts.join("") : parts;
  };
}
