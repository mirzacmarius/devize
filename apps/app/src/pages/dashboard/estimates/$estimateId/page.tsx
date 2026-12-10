import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { EstimatePage } from "./_components/estimate-page";

export default function Page() {
  const t = useScopedI18n("estimates");
  usePageTitle(t("title"));
  return <EstimatePage />;
}
