import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { OfferPage } from "./_components/offer-page";

/**
 * An Ofertă's link, which the firm sends its client. The token in the address
 * is its only key, so search engines don't index it and the pages it links to
 * aren't told where the visitor came from (worker/index.ts sends both, with
 * the firm's name for a chat's preview).
 */
export default function Page() {
  const t = useScopedI18n("offerPage");
  usePageTitle(t("title"));
  return <OfferPage />;
}
