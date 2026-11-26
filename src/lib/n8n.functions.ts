import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { n8nEventTypes, serviceScopes, initialWorkflows } from "./n8n";

type Ctx = { supabase: import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>; userId: string };
async function requirePlatformAdmin(context: Ctx) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("Platform administrator access required.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const getPlatformAccess = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  return { isPlatformAdmin: Boolean(data) };
});

export const getAutomationOverview = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const admin = await requirePlatformAdmin(context);
  const { n8nConfig } = await import("./n8n.server");
  const cfg = n8nConfig();
  const [wf, ex, cr, au, orgs, ev] = await Promise.all([
    admin.from("n8n_workflows").select("*").order("workflow_key"),
    admin.from("n8n_workflow_executions").select("id,organization_id,business_id,workflow_key,event_id,n8n_execution_id,status,is_test,started_at,completed_at,error_message,retry_count,next_attempt_at,created_at").order("created_at", { ascending: false }).limit(100),
    admin.from("n8n_service_credentials").select("id,name,organization_id,business_id,scopes,token_prefix,rate_limit_per_minute,expires_at,revoked_at,last_used_at,created_at").order("created_at", { ascending: false }),
    admin.from("n8n_api_audit").select("id,credential_id,organization_id,operation,outcome,status_code,record_id,created_at").order("created_at", { ascending: false }).limit(50),
    admin.from("organizations").select("id,name,org_businesses(id,name,archived_at)").order("name"),
    admin.from("n8n_events").select("id,event_type,organization_id,routed,created_at").order("created_at", { ascending: false }).limit(50),
  ]);
  if (wf.error || ex.error || cr.error || au.error || orgs.error || ev.error) throw new Error("Automation data could not be read.");
  return { config: { connected: cfg.configured, timeoutMs: cfg.timeoutMs, maxAttempts: cfg.maxAttempts }, workflows: wf.data, executions: ex.data, credentials: cr.data, audit: au.data, organizations: orgs.data, events: ev.data, catalog: initialWorkflows };
});

export const testN8n = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await requirePlatformAdmin(context);
  const { testN8nConnection } = await import("./n8n.server");
  return testN8nConnection();
});

const workflowInput = z.object({
  workflow_key: z.string().regex(/^[a-z0-9_.-]{3,64}$/), workflow_name: z.string().trim().min(2).max(120), description: z.string().trim().max(500).nullable(),
  n8n_workflow_id: z.string().trim().max(64).nullable(), event_type: z.enum(n8nEventTypes),
  agent_key: z.enum(["avery", "rhea", "nova", "iris", "marcus", "juno", "elena", "theo"]).nullable(),
  webhook_path: z.string().regex(/^[A-Za-z0-9/_-]{1,120}$/).nullable(),
});
export const upsertWorkflow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => workflowInput.parse(d)).handler(async ({ context, data }) => {
  const admin = await requirePlatformAdmin(context);
  const { webhook_path, ...rest } = data;
  const { data: existing } = await admin.from("n8n_workflows").select("configuration,event_type,configuration").eq("workflow_key", data.workflow_key).maybeSingle();
  const configuration = { ...((existing?.configuration as Record<string, unknown>) ?? {}), webhook_path };
  // Changing the trigger or endpoint invalidates a previous test result.
  const changed = !existing || existing.event_type !== data.event_type || (existing.configuration as { webhook_path?: string } | null)?.webhook_path !== webhook_path;
  const { error } = await admin.from("n8n_workflows").upsert({ ...rest, configuration, ...(changed ? { last_test_status: null, last_tested_at: null, enabled: false } : {}) }, { onConflict: "workflow_key" });
  if (error) throw new Error("Workflow could not be saved.");
  return { success: true };
});

export const setWorkflowEnabled = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ workflow_key: z.string(), enabled: z.boolean() }).parse(d)).handler(async ({ context, data }) => {
  const admin = await requirePlatformAdmin(context);
  if (data.enabled) {
    const { data: wf } = await admin.from("n8n_workflows").select("last_test_status").eq("workflow_key", data.workflow_key).maybeSingle();
    if (wf?.last_test_status !== "passed") throw new Error("Run a successful test before enabling this workflow.");
  }
  const { error } = await admin.from("n8n_workflows").update({ enabled: data.enabled }).eq("workflow_key", data.workflow_key);
  if (error) throw new Error("Workflow could not be updated.");
  return { success: true };
});

export const testWorkflow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ workflow_key: z.string(), organization_id: z.string().uuid(), business_id: z.string().uuid(), api_base: z.string().url() }).parse(d)).handler(async ({ context, data }) => {
  const admin = await requirePlatformAdmin(context);
  const { buildEventEnvelope } = await import("./n8n");
  const { postToWorkflow } = await import("./n8n.server");
  const [{ data: wf }, { data: biz }] = await Promise.all([
    admin.from("n8n_workflows").select("*").eq("workflow_key", data.workflow_key).maybeSingle(),
    admin.from("org_businesses").select("id,organization_id").eq("id", data.business_id).eq("organization_id", data.organization_id).maybeSingle(),
  ]);
  if (!wf || !biz) throw new Error("Workflow or business not found.");
  const { data: row, error } = await admin.from("n8n_workflow_executions").insert({ organization_id: data.organization_id, business_id: biz.id, workflow_key: wf.workflow_key, is_test: true, status: "delivering", started_at: new Date().toISOString() }).select("id").single();
  if (error) throw new Error("Test run could not be recorded.");
  const now = new Date().toISOString();
  const envelope = buildEventEnvelope({ id: row.id, event_type: wf.event_type, organization_id: data.organization_id, business_id: biz.id, initiating_user_id: context.userId, record_type: "test", record_id: row.id, payload: {}, created_at: now }, wf.workflow_key, row.id, new URL(data.api_base).origin, true);
  const r = await postToWorkflow(wf.configuration, envelope);
  await Promise.all([
    admin.from("n8n_workflow_executions").update({ status: r.ok ? "delivered" : "failed", completed_at: r.ok ? null : now, error_message: r.ok ? null : r.error, n8n_execution_id: r.ok ? r.executionId : null }).eq("id", row.id),
    admin.from("n8n_workflows").update({ last_test_status: r.ok ? "passed" : "failed", last_tested_at: now }).eq("workflow_key", wf.workflow_key),
  ]);
  return { ok: r.ok, message: r.ok ? "Test event accepted by n8n." : r.error };
});

export const dispatchNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ api_base: z.string().url() }).parse(d)).handler(async ({ context, data }) => {
  const admin = await requirePlatformAdmin(context);
  const { dispatchDue, n8nConfig } = await import("./n8n.server");
  if (!n8nConfig().configured) return { claimed: 0, delivered: 0, failed: 0, dead: 0, note: "n8n not connected; events remain queued." };
  return dispatchDue(admin, new URL(data.api_base).origin, 50);
});

export const requeueDelivery = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d)).handler(async ({ context, data }) => {
  const admin = await requirePlatformAdmin(context);
  const { error } = await admin.from("n8n_workflow_executions").update({ status: "queued", retry_count: 0, next_attempt_at: new Date().toISOString(), error_message: null, completed_at: null }).eq("id", data.id).in("status", ["dead", "failed"]).not("event_id", "is", null);
  if (error) throw new Error("Delivery could not be requeued.");
  return { success: true };
});

export const issueCredential = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ name: z.string().trim().min(2).max(80), organization_id: z.string().uuid(), business_id: z.string().uuid().nullable(), scopes: z.array(z.enum(serviceScopes)).min(1), days: z.number().int().min(1).max(365), rate_limit_per_minute: z.number().int().min(1).max(1000) }).parse(d)).handler(async ({ context, data }) => {
  const admin = await requirePlatformAdmin(context);
  if (data.business_id) {
    const { data: b } = await admin.from("org_businesses").select("id").eq("id", data.business_id).eq("organization_id", data.organization_id).maybeSingle();
    if (!b) throw new Error("Business does not belong to that organisation.");
  }
  const { newServiceToken, hashToken } = await import("./n8n.server");
  const token = newServiceToken();
  const { error } = await admin.from("n8n_service_credentials").insert({ name: data.name, organization_id: data.organization_id, business_id: data.business_id, scopes: [...new Set(data.scopes)], token_hash: hashToken(token), token_prefix: token.slice(0, 14), rate_limit_per_minute: data.rate_limit_per_minute, expires_at: new Date(Date.now() + data.days * 86400000).toISOString(), created_by: context.userId });
  if (error) throw new Error("Credential could not be issued.");
  return { token }; // Shown once; only the hash is stored.
});

export const revokeCredential = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d)).handler(async ({ context, data }) => {
  const admin = await requirePlatformAdmin(context);
  const { error } = await admin.from("n8n_service_credentials").update({ revoked_at: new Date().toISOString() }).eq("id", data.id).is("revoked_at", null);
  if (error) throw new Error("Credential could not be revoked.");
  return { success: true };
});
