import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { RatesPage } from "./_components/rates-page";

export default function Page() {
  const t = useScopedI18n("rates");
  usePageTitle(t("title"));
  return <RatesPage />;
}
