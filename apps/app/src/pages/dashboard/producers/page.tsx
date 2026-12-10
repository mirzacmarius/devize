import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { ProducersPage } from "./_components/producers-page";

export default function Page() {
  const t = useScopedI18n("producers");
  usePageTitle(t("title"));
  return <ProducersPage />;
}
