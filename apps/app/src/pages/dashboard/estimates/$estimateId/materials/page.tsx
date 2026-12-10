import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { MaterialsPage } from "./_components/materials-page";

export default function Page() {
  const t = useScopedI18n("materials");
  usePageTitle(t("title"));
  return <MaterialsPage />;
}
