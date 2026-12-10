import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { PricesPage } from "./_components/prices-page";

export default function Page() {
  const t = useScopedI18n("prices");
  usePageTitle(t("title"));
  return <PricesPage />;
}
