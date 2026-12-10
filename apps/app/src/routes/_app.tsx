import { api } from "@devize/backend/convex/_generated/api";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { DashboardLayout } from "@/pages/dashboard/layout";

/** The pages inside the app's frame: the sidebar, and the page beside it. */
export const Route = createFileRoute("/_app")({
  loader: ({ context: { convex } }) => {
    convex.prewarmQuery({ query: api.users.getUser, args: {} });
    convex.prewarmQuery({
      query: api.accounts.organizations.listMine,
      args: {},
    });
    convex.prewarmQuery({ query: api.admin.viewer, args: {} });
  },
  component: Layout,
});

function Layout() {
  return (
    <DashboardLayout>
      <Outlet />
    </DashboardLayout>
  );
}
