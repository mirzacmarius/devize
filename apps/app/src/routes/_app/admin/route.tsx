import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AdminLayout } from "@/pages/dashboard/admin/layout";

export const Route = createFileRoute("/_app/admin")({ component: Layout });

function Layout() {
  return (
    <AdminLayout>
      <Outlet />
    </AdminLayout>
  );
}
