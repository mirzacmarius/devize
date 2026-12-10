import type { ReactNode } from "react";
import { usePageTitle } from "@/components/page-title";
import { StandalonePage } from "@/components/standalone-page";
import { useScopedI18n } from "@/locales/client";

export function OnboardingLayout({ children }: { children: ReactNode }) {
  const t = useScopedI18n("onboarding");
  usePageTitle(t("title"));
  return <StandalonePage>{children}</StandalonePage>;
}
