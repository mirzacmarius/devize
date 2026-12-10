import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { StatsPage } from "../_components/stats-page";

export default function Page() {
  const t = useScopedI18n("producers");
  usePageTitle(t("stats.title"));
  return <StatsPage />;
}
