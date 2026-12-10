import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { NewNorm } from "./new-norm";

export default function Page() {
  const t = useScopedI18n("norm");
  usePageTitle(t("form.newTitle"));
  return <NewNorm />;
}
