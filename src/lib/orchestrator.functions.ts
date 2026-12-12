import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { tenantInput } from "./organization-context";
import type { ProviderUsage } from "./provider-usage";

/** Runs and agent messages for exactly the selected business. */
export const getOrchestrationData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => tenantInput.parse(input))
  .handler(async ({ context, data }) => {
    const { requireOrganization } = await import("./organizations.server");
    const scope = await requireOrganization(context.supabase, context.userId, data, "read");
    if (!scope.business) return { runs: [], events: [] };
    const c = context.supabase;
    const [runs, events] = await Promise.all([
      c.from("agent_executions").select("id,agent_key,trigger_type,status,input_summary,output_summary,error_code,started_at,completed_at,duration_ms,estimated_cost,provider_usage,parent_execution_id,retry_of,depth,brief_id")
        .eq("organization_id", data.organizationId).eq("business_id", scope.business.id).order("started_at", { ascending: false }).limit(200),
      c.from("agent_events").select("id,from_agent,to_agent,kind,payload,from_execution_id,to_execution_id,created_at")
        .eq("organization_id", data.organizationId).eq("business_id", scope.business.id).order("created_at", { ascending: false }).limit(200),
    ]);
    if (runs.error || events.error) throw new Error("Agent run history could not be read. Please retry.");
    return { runs: (runs.data ?? []).map(r => ({ ...r, provider_usage: (r.provider_usage ?? {}) as ProviderUsage })), events: (events.data ?? []).map(e => ({ ...e, payload: (e.payload ?? {}) as Record<string, string | null> })) };
  });
