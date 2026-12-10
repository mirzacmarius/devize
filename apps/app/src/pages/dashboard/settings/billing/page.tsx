import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { BillingSettings } from "./_components/billing-settings";

export default function Page() {
  const t = useScopedI18n("settings");
  usePageTitle(t("tabs.billing"));
  return <BillingSettings />;
}
