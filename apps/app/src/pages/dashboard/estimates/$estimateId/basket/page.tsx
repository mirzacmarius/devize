import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { BasketPage } from "./_components/basket-page";

export default function Page() {
  const t = useScopedI18n("prices.basket");
  usePageTitle(t("title"));
  return <BasketPage />;
}
