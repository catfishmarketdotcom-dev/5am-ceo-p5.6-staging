import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { tenantInput, canAdminister } from "./organization-context";

export const getExecutionState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(tenantInput)
  .handler(async ({ context, data }) => {
    const { requireOrganization } = await import("./organizations.server");
    const scope = await requireOrganization(context.supabase, context.userId, data);
    const [limits, policies, overrides] = await Promise.all([
      scope.business ? context.supabase.from("org_agent_execution_limits").select("agent_key,last_started_at,next_allowed_at").eq("business_id", scope.business.id).eq("organization_id", data.organizationId) : Promise.resolve({ data: [], error: null }),
      context.supabase.from("agent_execution_policies").select("agent_key,cooldown_seconds"),
      context.supabase.from("organization_execution_policies").select("agent_key,cooldown_seconds").eq("organization_id", data.organizationId),
    ]);
    if (limits.error || policies.error || overrides.error) throw new Error("Execution settings could not be read.");
    const keys = ["ceo","scout","research","social","sales","content","finance","operations"];
    return { businessId: scope.business?.id ?? null, limits: limits.data ?? [], policies: keys.map(agent_key => ({ agent_key, cooldown_seconds: overrides.data?.find(p => p.agent_key === agent_key)?.cooldown_seconds ?? policies.data?.find(p => p.agent_key === agent_key)?.cooldown_seconds ?? 900 })), isAdmin: canAdminister(scope.membership.role), serverNow: new Date().toISOString() };
  });

export const administerExecution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => tenantInput.extend({ businessId: z.string().uuid(), agent: z.enum(["ceo", "scout", "research", "social", "sales", "content", "finance", "operations"]), seconds: z.number().int().min(1).max(86400).nullable(), reset: z.boolean(), reason: z.string().trim().min(5).max(500) }).parse(data))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const { requireOrganization } = await import("./organizations.server");
    await requireOrganization(supabase, context.userId, data, "admin");
    const { error } = await supabase.rpc("p2_admin_execution", { p_business: data.businessId, p_agent: data.agent, p_seconds: data.seconds ?? 0, p_reset: data.reset, p_reason: data.reason });
    if (error) throw new Error("Execution settings could not be updated.");
    return { success: true };
  });