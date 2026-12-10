import { api } from "@devize/backend/convex/_generated/api";
import { PageHeader } from "@devize/ui/page-header";
import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { NotFound } from "@/components/not-found";
import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";
import { AdminNav } from "./_components/admin-nav";

/**
 * Devize staff only: anyone else gets the not-found page. Every admin
 * function checks again in Convex.
 */
export function AdminLayout({ children }: { children: ReactNode }) {
  const t = useScopedI18n("admin");
  usePageTitle(t("title"));
  const viewer = useQuery(api.admin.viewer);
  if (viewer === undefined) {
    return null;
  }
  if (!viewer.isSuperAdmin) {
    return <NotFound />;
  }
  return (
    <>
      <PageHeader title={t("title")} />
      <AdminNav />
      {children}
    </>
  );
}
