import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { CatalogPage } from "./_components/catalog-page";

export default function Page() {
  const t = useScopedI18n("catalog");
  usePageTitle(t("title"));
  return <CatalogPage />;
}
