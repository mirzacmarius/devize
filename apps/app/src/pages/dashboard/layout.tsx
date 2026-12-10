import { api } from "@devize/backend/convex/_generated/api";
import { AppMain, AppShell, AppSidebar } from "@devize/ui/app-shell";
import { Navigate } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { FirmProvider } from "@/components/firm-provider";
import { CommandMenuProvider } from "./_components/command-menu";
import { MobileNav } from "./_components/mobile-nav";
import { SidebarContent } from "./_components/sidebar-content";
import { TermsNotice } from "./_components/terms-notice";

/** The app's frame before its user and firms arrive. */
export function EmptyFrame() {
  return (
    <AppShell>
      <AppSidebar />
      <AppMain />
    </AppShell>
  );
}

/**
 * The app's frame: the sidebar, and the page beside it. Its user and firms
 * come from Convex, whose subscriptions the route's loader already started
 * (routes/_app.tsx), so coming from a page outside it shows the empty frame
 * at most for a moment.
 */
export function DashboardLayout({ children }: { children: ReactNode }) {
  const user = useQuery(api.users.getUser);
  const firms = useQuery(api.accounts.organizations.listMine);
  const viewer = useQuery(api.admin.viewer);
  // Signing out makes the user null before the route guards run again: they
  // send to the sign-in page, so this mustn't send to onboarding first.
  if (
    user === undefined ||
    user === null ||
    firms === undefined ||
    viewer === undefined
  ) {
    return <EmptyFrame />;
  }
  if (!user.username) {
    return <Navigate to="/onboarding" replace />;
  }
  // Every Deviz, client and rate belongs to a Firmă, so create one first.
  if (firms.length === 0) {
    return <Navigate to="/onboarding/firm" replace />;
  }
  const { isSuperAdmin } = viewer;
  return (
    <FirmProvider firms={firms}>
      <CommandMenuProvider isSuperAdmin={isSuperAdmin}>
        <AppShell>
          <AppSidebar>
            <SidebarContent isSuperAdmin={isSuperAdmin} />
          </AppSidebar>
          <AppMain>
            <MobileNav isSuperAdmin={isSuperAdmin} />
            <TermsNotice />
            {children}
          </AppMain>
        </AppShell>
      </CommandMenuProvider>
    </FirmProvider>
  );
}
