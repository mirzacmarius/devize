import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { SystemsPage } from "../_components/systems-page";

export default function Page() {
  const t = useScopedI18n("compatibility.producerSystems");
  usePageTitle(t("metaTitle"));
  return <SystemsPage />;
}
