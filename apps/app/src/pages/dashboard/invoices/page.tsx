import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { InvoiceList } from "./_components/invoice-list";

export default function Page() {
  const t = useScopedI18n("invoices");
  usePageTitle(t("title"));
  return <InvoiceList />;
}
