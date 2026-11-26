import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { canAdminister, canOperate, type TenantInput } from "./organization-context";

export async function requireOrganization(client: SupabaseClient<Database>, userId: string, input: TenantInput, capability: "read" | "operate" | "admin" | "review" = "read") {
  const { data: membership, error } = await client.from("organization_memberships").select("role,status").eq("organization_id", input.organizationId).eq("user_id", userId).eq("status", "active").maybeSingle();
  const { data: organization, error: orgError } = await client.from("organizations").select("*").eq("id", input.organizationId).eq("status", "active").maybeSingle();
  if (error || orgError || !membership || !organization) throw new Error("Organisation access is unavailable.");
  if ((capability === "operate" && !canOperate(membership.role)) || (capability === "admin" && !canAdminister(membership.role)) || (capability === "review" && membership.role === "viewer")) throw new Error("Your organisation role does not permit this action.");
  const { data: business, error: businessError } = input.businessId ? await client.from("org_businesses").select("*").eq("id", input.businessId).eq("organization_id", input.organizationId).maybeSingle() : { data: null, error: null };
  if (businessError || (input.businessId && !business)) throw new Error("Business access is unavailable.");
  if (business?.archived_at && capability !== "read") throw new Error("This business is archived and read-only. Restore it to make changes.");
  return { organization, membership, business };
}