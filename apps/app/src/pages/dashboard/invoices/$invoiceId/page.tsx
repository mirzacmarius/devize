import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { InvoicePage } from "./_components/invoice-page";

export default function Page() {
  const t = useScopedI18n("invoices");
  usePageTitle(t("title"));
  return <InvoicePage />;
}
