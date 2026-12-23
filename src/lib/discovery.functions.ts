import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { tenantInput } from "./organization-context";
import { discoveryFieldKeys, discoveryMessages, type DiscoveryResult } from "./discovery";

export const getDiscoveryState = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator(tenantInput).handler(async ({ context, data }) => {
  const { requireOrganization } = await import("./organizations.server");
  const { discoveryMode } = await import("./discovery-providers.server");
  const scope = await requireOrganization(context.supabase, context.userId, data);
  const mode = discoveryMode();
  if (!scope.business) return { mode, runs: [], findings: [], reviews: [], current: {} as Record<string, string> };
  const c = context.supabase;
  const [runs, findings, reviews] = await Promise.all([
    c.from("org_discovery_runs").select("id,website_url,provider_mode,status,stage,error_code,error_message,pages,usage,findings_count,discarded_count,started_at,finished_at,seal_status,sealed_at")
      .eq("organization_id", data.organizationId).eq("business_id", scope.business.id).order("created_at", { ascending: false }).limit(5),
    c.from("org_discovery_findings").select("id,run_id,field_key,suggested_value,evidence_snippet,source_url,confidence,validation_status,status,applied_value,created_at,sealed")
      .eq("organization_id", data.organizationId).eq("business_id", scope.business.id).eq("status", "pending").order("created_at", { ascending: false }).order("id").limit(100),
    c.from("org_discovery_reviews").select("id,finding_id,action,field_key,suggested_value,applied_value,previous_value,replaced_existing,source_url,note,created_at,evidence_origin")
      .eq("organization_id", data.organizationId).eq("business_id", scope.business.id).order("created_at", { ascending: false }).order("id").limit(50),
  ]);
  if (runs.error || findings.error || reviews.error) throw new Error("Discovery records could not be read.");
  const business: Record<string, unknown> = scope.business;
  const current = Object.fromEntries(discoveryFieldKeys.map((k) => [k, typeof business[k] === "string" ? String(business[k]).trim() : ""]));
  return {
    mode, current,
    runs: (runs.data ?? []).map((r) => ({ ...r, pages: z.array(z.object({ kind: z.string(), url: z.string(), status: z.string() })).catch([]).parse(r.pages), usage: z.object({
      mode: z.string().optional(),
      scrape: z.object({ attempts: z.number().nullable().optional(), pages: z.number().nullable().optional(), credits: z.number().nullable().optional(), cost_status: z.string().optional() }).optional(),
      ai: z.object({ model: z.string().optional(), calls: z.number().nullable().optional(), input_tokens: z.number().nullable().optional(), output_tokens: z.number().nullable().optional(), cost_credits: z.number().nullable().optional(), cost_status: z.string().optional() }).optional(),
    }).catch({}).parse(r.usage) })),
    findings: (findings.data ?? []).map((f) => ({ ...f, confidence: Number(f.confidence) })),
    reviews: reviews.data ?? [],
  };
});

export const startDiscovery = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(tenantInput.extend({ url: z.string().trim().min(1).max(500) }))
  .handler(async ({ context, data }): Promise<DiscoveryResult> => {
    const { requireOrganization } = await import("./organizations.server");
    const scope = await requireOrganization(context.supabase, context.userId, data, "operate");
    if (!scope.business) throw new Error("Select a business first.");
    const { discoveryMode, fixtureDiscoveryPorts } = await import("./discovery-providers.server");
    const mode = discoveryMode();
    // Fail closed: real websites are read only when this environment has been explicitly switched to live.
    if (mode === "off") return { status: "failed", code: "NOT_ENABLED", message: discoveryMessages.NOT_ENABLED };
    const ports = fixtureDiscoveryPorts();
    const { runDiscovery } = await import("./discovery.server");
    // The caller's access was checked above. Results are sealed with the server's own client, which the signed-in person cannot use.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return runDiscovery(context.supabase, { organizationId: data.organizationId, businessId: scope.business.id }, data.url, ports, supabaseAdmin);
  });

const decisionResult = z.discriminatedUnion("status", [
  z.object({ status: z.enum(["accepted", "edited"]), replaced_existing: z.boolean() }),
  z.object({ status: z.literal("rejected") }),
  z.object({ status: z.literal("confirmation_required"), current_value: z.string() }),
  z.object({ status: z.literal("already_decided"), stored: z.string() }),
]);
export type DecisionResult = z.infer<typeof decisionResult> | { status: "error"; message: string };

export const decideFinding = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(tenantInput.extend({
    findingId: z.string().uuid(), action: z.enum(["accept", "edit", "reject"]), value: z.string().max(20000).optional(),
    confirmReplace: z.boolean().default(false), note: z.string().max(1000).optional(),
  }))
  .handler(async ({ context, data }): Promise<DecisionResult> => {
    const { requireOrganization } = await import("./organizations.server");
    const scope = await requireOrganization(context.supabase, context.userId, data, "operate");
    if (!scope.business) throw new Error("Select a business first.");
    // The finding must belong to exactly the active organisation and business; the database re-checks role and state.
    const { data: finding, error } = await context.supabase.from("org_discovery_findings").select("id")
      .eq("id", data.findingId).eq("organization_id", data.organizationId).eq("business_id", scope.business.id).maybeSingle();
    if (error || !finding) return { status: "error", message: "This finding is unavailable." };
    const decided = await context.supabase.rpc("d1_decide_finding", {
      p_finding: data.findingId, p_action: data.action, p_value: data.value ?? "", p_confirm_replace: data.confirmReplace, p_note: data.note ?? "",
    });
    if (decided.error) {
      return { status: "error", message: decided.error.code === "22023" ? "That cannot be saved. Check the value is not empty or too long. Findings without verified, server-sealed evidence can only be edited or rejected." : "Your role does not permit this decision, or the business is read-only." };
    }
    const parsed = decisionResult.safeParse(decided.data);
    return parsed.success ? parsed.data : { status: "error", message: "The decision could not be confirmed. Reload and check the review history." };
  });
