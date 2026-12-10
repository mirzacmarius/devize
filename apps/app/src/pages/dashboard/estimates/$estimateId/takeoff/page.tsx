import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { TakeoffPage } from "./_components/takeoff-page";

export default function Page() {
  const t = useScopedI18n("takeoff");
  usePageTitle(t("title"));
  return <TakeoffPage />;
}
