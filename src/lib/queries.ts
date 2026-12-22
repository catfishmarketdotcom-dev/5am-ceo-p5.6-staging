import { queryOptions } from "@tanstack/react-query";
import { getOrchestrationData } from "./orchestrator.functions";
import { supabase } from "@/integrations/supabase/client";
import { getExecutionState } from "./execution-control.functions";
import { getOrganizationContext, getOrganizationData } from "./organizations.functions";
import { getDiscoveryState } from "./discovery.functions";
import { currentTenant, tenantKey } from "./organization-context";

export const organizationContextQuery = () => queryOptions({ queryKey: ["organization_context"], queryFn: () => getOrganizationContext(), staleTime: 0 });
export const executionStateQuery = () => queryOptions({ queryKey: ["execution_state", ...tenantKey()], queryFn: () => getExecutionState({ data: currentTenant() }), staleTime: 0 });
export const profileQuery = () =>
  queryOptions({
    queryKey: ["profile"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", u.user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });


export const businessQuery = () => queryOptions({ queryKey: ["business", ...tenantKey()], queryFn: async () => (await getOrganizationData({ data: currentTenant() })).business });
export const latestBriefQuery = () => queryOptions({ queryKey: ["briefs", "latest", ...tenantKey()], queryFn: async () => (await getOrganizationData({ data: currentTenant() })).brief });
export const opportunitiesQuery = () => queryOptions({ queryKey: ["opportunities", ...tenantKey()], queryFn: async () => (await getOrganizationData({ data: currentTenant() })).opportunities });
export const tasksQuery = () => queryOptions({ queryKey: ["tasks", ...tenantKey()], queryFn: async () => (await getOrganizationData({ data: currentTenant() })).tasks });
export const agentLogsQuery = (limit = 50) => queryOptions({ queryKey: ["agent_logs", limit, ...tenantKey()], queryFn: async () => (await getOrganizationData({ data: currentTenant() })).logs.slice(0, limit) });
export const agentSettingsQuery = () => queryOptions({ queryKey: ["agent_settings", ...tenantKey()], queryFn: async () => (await getOrganizationData({ data: currentTenant() })).settings });
export const mentionsQuery = (status?: string) => queryOptions({ queryKey: ["mentions", status ?? "all", ...tenantKey()], queryFn: async () => { const rows = (await getOrganizationData({ data: currentTenant() })).mentions; return status ? rows.filter(r => r.status === status) : rows; } });
export const monitorKeywordsQuery = () => queryOptions({ queryKey: ["monitor_keywords", ...tenantKey()], queryFn: async () => (await getOrganizationData({ data: currentTenant() })).keywords });
export const knowledgeQuery = () => queryOptions({ queryKey: ["business_knowledge", ...tenantKey()], queryFn: async () => (await getOrganizationData({ data: currentTenant() })).knowledge });
export const orchestrationQuery = () => queryOptions({ queryKey: ["orchestration", ...tenantKey()], queryFn: () => getOrchestrationData({ data: currentTenant() }), staleTime: 0 });
export const discoveryQuery = () => queryOptions({ queryKey: ["discovery", ...tenantKey()], queryFn: () => getDiscoveryState({ data: currentTenant() }), staleTime: 0 });
