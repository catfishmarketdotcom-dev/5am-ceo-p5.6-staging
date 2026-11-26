import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { DashboardShell } from "@/components/dashboard-shell";
import { getOrganizationContext } from "@/lib/organizations.functions";
import { setTenant } from "@/lib/organization-context";

export const Route = createFileRoute("/_authenticated/dashboard")({
  beforeLoad: async ({ location }) => {
    const state = await getOrganizationContext();
    setTenant(state.active ? { organizationId: state.active.id, businessId: state.business?.id ?? null } : null, state.userId, state.active?.role);
    if ((!state.active || !state.business) && location.pathname !== "/dashboard/organization") throw redirect({ to: "/dashboard/organization" });
    return { organizationState: state };
  },
  component: () => <DashboardShell><Outlet /></DashboardShell>,
});
