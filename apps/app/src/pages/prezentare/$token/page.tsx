import { usePageTitle } from "@/components/page-title";
import { StandalonePage } from "@/components/standalone-page";
import { useScopedI18n } from "@/locales/client";
import { PresentationPage } from "./_components/presentation-page";

/**
 * The page presenting Devize to a Producător that showed interest. The token
 * in the address is its only key, so search engines don't index it and the
 * pages it links to aren't told where the visitor came from (worker/index.ts).
 */
export default function Page() {
  const t = useScopedI18n("presentation");
  usePageTitle(t("title"));
  return (
    <StandalonePage>
      <PresentationPage />
    </StandalonePage>
  );
}
