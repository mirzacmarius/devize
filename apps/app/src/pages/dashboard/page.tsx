import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { HomePage } from "./_components/home-page";

export default function Page() {
  const t = useScopedI18n("home");
  usePageTitle(t("title"));
  return <HomePage />;
}
