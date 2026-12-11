import { useScopedI18n } from "@/locales/client";

/** Says how many line items got new prices, or that none changed. */
export function useRefreshedMessage() {
  const t = useScopedI18n("estimate");
  return (changed: number) =>
    changed > 0
      ? t("actions.pricesRefreshed", { count: changed })
      : t("actions.pricesUnchanged");
}
