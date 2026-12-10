import { usePageTitle } from "@/components/page-title";
import { StandalonePage } from "@/components/standalone-page";
import { useScopedI18n } from "@/locales/client";
import { ClaimPage } from "./_components/claim-page";

export default function Page() {
  const t = useScopedI18n("claim");
  usePageTitle(t("title"));
  return (
    <StandalonePage>
      <ClaimPage />
    </StandalonePage>
  );
}
