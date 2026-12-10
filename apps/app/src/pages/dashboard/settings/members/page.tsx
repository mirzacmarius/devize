import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { MembersSettings } from "./_components/members-settings";

export default function Page() {
  const t = useScopedI18n("settings");
  usePageTitle(t("tabs.members"));
  return <MembersSettings />;
}
