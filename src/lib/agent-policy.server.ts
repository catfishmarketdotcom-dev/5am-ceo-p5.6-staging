import type { SupabaseClient } from "@supabase/supabase-js";
import { mergeAgentSettings, pausedAgentIds, type AgentSetting } from "./execution";

/** Organisation defaults plus the active business's overrides; other businesses' overrides are never read. */
export async function readAgentPolicy(supabase: SupabaseClient, organizationId: string, businessId: string) {
  const { data, error } = await supabase.from("org_agent_settings")
    .select("agent,enabled,custom_prompt,business_id").eq("organization_id", organizationId)
    .or(`business_id.is.null,business_id.eq.${businessId}`);
  if (error) throw new Error("Agent settings could not be read. Please retry; no agent work was started.");
  const rows = (data ?? []) as Array<AgentSetting & { business_id: string | null }>;
  return { settings: mergeAgentSettings(rows), paused: pausedAgentIds(rows) };
}
