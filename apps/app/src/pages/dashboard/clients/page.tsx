import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { ClientList } from "./_components/client-list";

export default function Page() {
  const t = useScopedI18n("clients");
  usePageTitle(t("title"));
  return <ClientList />;
}
