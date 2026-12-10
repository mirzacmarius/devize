import { createFileRoute, Outlet } from "@tanstack/react-router";
import { OnboardingLayout } from "@/pages/onboarding/layout";

export const Route = createFileRoute("/onboarding")({ component: Layout });

function Layout() {
  return (
    <OnboardingLayout>
      <Outlet />
    </OnboardingLayout>
  );
}
