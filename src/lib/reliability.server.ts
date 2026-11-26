import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { normalizeSourceUrl } from "./reliability";

const claimSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("claimed"), token: z.string().uuid() }),
  z.object({ status: z.literal("reused"), briefId: z.string().uuid() }),
  z.object({ status: z.literal("in_progress"), retryAt: z.string() }),
]);
export async function claimBrief(client: SupabaseClient, userId: string, businessId: string, date: string, regenerate: boolean) {
  const { data, error } = await client.rpc("p2_claim_brief", {
    p_user: userId, p_business: businessId, p_date: date, p_regenerate: regenerate,
  });
  if (error) throw new Error("The daily brief could not be reserved. Check agent settings and retry.");
  return claimSchema.parse(data);
}
export async function releaseBrief(client: SupabaseClient, userId: string, businessId: string, date: string, token: string) {
  const { error } = await client.rpc("p2_release_brief", { p_user: userId, p_business: businessId, p_date: date, p_token: token });
  if (error) console.error("Brief claim release failed; bounded lease will expire.");
}
export async function commitBrief(client: SupabaseClient, userId: string, businessId: string, date: string, token: string, output: unknown) {
  const { data, error } = await client.rpc("p2_commit_brief", {
    p_user: userId, p_business: businessId, p_date: date, p_token: token, p_output: output,
  });
  if (error) throw new Error("The brief could not be saved. It may have expired or an agent was paused; please retry.");
  return z.string().uuid().parse(data);
}
export type OpportunityInput = { title: string; summary: string; source_agent: string; score: number; source_url?: string | null; category?: string };
export async function saveOpportunities(client: SupabaseClient, userId: string, businessId: string, opportunities: OpportunityInput[]) {
  const { data, error } = await client.rpc("p2_save_opportunities", {
    p_user: userId, p_business: businessId,
    p_items: opportunities.map(o => ({ ...o, source_url: o.source_url ? normalizeSourceUrl(o.source_url) : null })),
    p_brief: null,
  });
  if (error) throw new Error("Opportunities could not be saved. Please retry.");
  return z.object({ inserted: z.number().int().nonnegative(), updated: z.number().int().nonnegative() }).parse(data);
}