import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { FirmSettings } from "./_components/firm-settings";

export default function Page() {
  const t = useScopedI18n("settings");
  usePageTitle(t("tabs.firm"));
  return <FirmSettings />;
}
