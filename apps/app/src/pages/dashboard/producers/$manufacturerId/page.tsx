import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { ProfilePage } from "./_components/profile-page";

export default function Page() {
  const t = useScopedI18n("producers");
  usePageTitle(t("title"));
  return <ProfilePage />;
}
