import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { NormPage } from "./_components/norm-page";

export default function Page() {
  const t = useScopedI18n("catalog");
  usePageTitle(t("title"));
  return <NormPage />;
}
