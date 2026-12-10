import { usePageTitle } from "@/components/page-title";
import { StandalonePage } from "@/components/standalone-page";
import { useScopedI18n } from "@/locales/client";
import { InvitationPage } from "./_components/invitation-page";

export default function Page() {
  const t = useScopedI18n("invite");
  usePageTitle(t("title"));
  return (
    <StandalonePage>
      <InvitationPage />
    </StandalonePage>
  );
}
