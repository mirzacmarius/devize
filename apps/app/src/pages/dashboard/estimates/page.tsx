import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { EstimateList } from "./_components/estimate-list";

export default function Page() {
  const t = useScopedI18n("estimates");
  usePageTitle(t("title"));
  return <EstimateList />;
}
