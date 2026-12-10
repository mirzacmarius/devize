import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { ProgressPage } from "./_components/progress-page";

export default function Page() {
  const t = useScopedI18n("progress");
  usePageTitle(t("title"));
  return <ProgressPage />;
}
