import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { ComparePage } from "./_components/compare-page";

export default function Page() {
  const t = useScopedI18n("compare");
  usePageTitle(t("title"));
  return <ComparePage />;
}
