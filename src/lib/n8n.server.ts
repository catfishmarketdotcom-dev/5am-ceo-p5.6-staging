import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { buildEventEnvelope, MAX_DELIVERY_ATTEMPTS, SERVICE_TOKEN_PREFIX, type ServiceScope, type StoredEvent } from "./n8n";

const GATEWAY = "https://connector-gateway.lovable.dev/n8n";
type Admin = SupabaseClient<Database>;

/** Server-only n8n configuration. Read per request (Workers bind env at request time). */
export function n8nConfig() {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["N8N_API_KEY"];
  const timeoutMs = Math.min(30000, Math.max(1000, Number(process.env["N8N_TIMEOUT_MS"] ?? 10000) || 10000));
  return { configured: Boolean(lovableKey && connectionKey), lovableKey, connectionKey, timeoutMs, maxAttempts: MAX_DELIVERY_ATTEMPTS, gateway: GATEWAY };
}

async function n8nFetch(path: string, init: RequestInit = {}) {
  const cfg = n8nConfig();
  if (!cfg.configured) return { ok: false as const, status: 0, error: "n8n is not connected." };
  try {
    const res = await fetch(`${cfg.gateway}${path}`, {
      ...init, signal: AbortSignal.timeout(cfg.timeoutMs),
      headers: { Authorization: `Bearer ${cfg.lovableKey}`, "X-Connection-Api-Key": cfg.connectionKey!, "Content-Type": "application/json", ...init.headers },
    });
    const text = await res.text();
    if (!res.ok) { console.error(`n8n request failed [${res.status}]: ${text.slice(0, 300)}`); return { ok: false as const, status: res.status, error: `n8n responded ${res.status}: ${text.slice(0, 200)}` }; }
    let body: unknown = null; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    return { ok: true as const, status: res.status, body };
  } catch (e) {
    return { ok: false as const, status: 0, error: e instanceof Error && e.name === "TimeoutError" ? "n8n timed out." : "n8n is unreachable." };
  }
}

export async function testN8nConnection() {
  const r = await n8nFetch("/api/v1/workflows?limit=50&excludePinnedData=true");
  if (!r.ok) return { ok: false, status: r.status, message: r.error };
  const list = ((r.body as { data?: { id: string; name: string; active: boolean }[] })?.data ?? []).map(w => ({ id: w.id, name: w.name, active: w.active }));
  return { ok: true, status: r.status, message: `Connected. ${list.length} workflow(s) visible.`, workflows: list };
}

function webhookPath(configuration: unknown) {
  const p = (configuration as { webhook_path?: unknown } | null)?.webhook_path;
  return typeof p === "string" && /^[A-Za-z0-9/_-]{1,120}$/.test(p) ? p.replace(/^\/+/, "") : null;
}

export async function postToWorkflow(configuration: unknown, envelope: unknown) {
  const path = webhookPath(configuration);
  if (!path) return { ok: false as const, status: 0, error: "Workflow has no valid webhook_path configured." };
  const r = await n8nFetch(`/webhook/${path}`, { method: "POST", body: JSON.stringify(envelope) });
  if (!r.ok) return r;
  const b = r.body as { executionId?: unknown } | null;
  return { ...r, executionId: b && typeof b === "object" && typeof b.executionId === "string" ? b.executionId : null };
}

/** Delivers due outbox rows. Leases via SKIP LOCKED so concurrent dispatchers never double-send. */
export async function dispatchDue(admin: Admin, apiBase: string, limit = 25) {
  const { data: claimed, error } = await admin.rpc("p5_claim_deliveries", { p_limit: limit });
  if (error) throw new Error("Delivery queue unavailable.");
  const summary = { claimed: claimed?.length ?? 0, delivered: 0, failed: 0, dead: 0 };
  if (!claimed?.length) return summary;
  const keys = [...new Set(claimed.map(c => c.workflow_key))];
  const eventIds = claimed.map(c => c.event_id).filter((v): v is string => Boolean(v));
  const [{ data: workflows }, { data: events }] = await Promise.all([
    admin.from("n8n_workflows").select("workflow_key,enabled,configuration").in("workflow_key", keys),
    admin.from("n8n_events").select("*").in("id", eventIds),
  ]);
  for (const d of claimed) {
    const wf = workflows?.find(w => w.workflow_key === d.workflow_key);
    const ev = events?.find(e => e.id === d.event_id) as StoredEvent | undefined;
    let result: { ok: boolean; error?: string; executionId?: string | null };
    if (!wf || !ev) result = { ok: false, error: "Workflow or event no longer exists." };
    else if (!wf.enabled) result = { ok: false, error: "Workflow is disabled; delivery held for retry." };
    else result = await postToWorkflow(wf.configuration, buildEventEnvelope(ev, d.workflow_key, d.id, apiBase));
    const { data: state } = await admin.rpc("p5_finish_delivery", { p_id: d.id, p_ok: result.ok, p_error: result.ok ? undefined : result.error, p_n8n_execution: result.executionId ?? undefined, p_max_retries: MAX_DELIVERY_ATTEMPTS });
    if (state === "delivered") summary.delivered++; else if (state === "dead") summary.dead++; else summary.failed++;
  }
  return summary;
}

export function hashToken(token: string) { return createHash("sha256").update(token, "utf8").digest("hex"); }
export function newServiceToken() { return SERVICE_TOKEN_PREFIX + randomBytes(32).toString("base64url"); }

export type ServiceAuth = { ok: true; credential_id: string; organization_id: string; business_id: string | null; created_by: string } | { ok: false; status: number; reason: string; retry_after?: number; credential_id?: string; organization_id?: string };

/** Authorises an inbound n8n call. Organisation always comes from the credential, never the payload. */
export async function authorizeService(admin: Admin, request: Request, scope: ServiceScope, businessId: string | null): Promise<ServiceAuth> {
  const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token || !token.startsWith(SERVICE_TOKEN_PREFIX) || token.length > 200) return { ok: false, status: 401, reason: "missing_credential" };
  const { data, error } = await admin.rpc("p5_authorize_service", { p_token_hash: hashToken(token), p_scope: scope, p_business: (businessId ?? null) as unknown as string });
  if (error || !data) return { ok: false, status: 503, reason: "authorization_unavailable" };
  return data as unknown as ServiceAuth;
}

export async function audit(admin: Admin, entry: { credential_id?: string | null; organization_id?: string | null; business_id?: string | null; operation: string; outcome: string; status_code: number; record_id?: string | null; detail?: string | null }) {
  await admin.from("n8n_api_audit").insert({ ...entry, detail: entry.detail?.slice(0, 500) ?? null });
}

/** Shared inbound handler wrapper: parse, authorise, audit, respond with safe errors. */
export async function handleInbound<T extends { business_id: string }>(request: Request, operation: string, scope: ServiceScope, parse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } }, run: (admin: Admin, auth: Extract<ServiceAuth, { ok: true }>, body: T) => Promise<{ status: number; record_id?: string | null; body: unknown }>) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let raw: unknown;
  try { raw = await request.json(); } catch { raw = null; }
  const parsed = parse(raw);
  const businessId = parsed.success ? parsed.data.business_id : null;
  const auth = await authorizeService(supabaseAdmin, request, scope, businessId);
  if (!auth.ok) {
    await audit(supabaseAdmin, { credential_id: auth.credential_id ?? null, organization_id: auth.organization_id ?? null, business_id: businessId, operation, outcome: auth.reason, status_code: auth.status });
    const headers: Record<string, string> = auth.retry_after ? { "Retry-After": String(auth.retry_after) } : {};
    return Response.json({ error: auth.reason }, { status: auth.status, headers });
  }
  if (!parsed.success) {
    await audit(supabaseAdmin, { credential_id: auth.credential_id, organization_id: auth.organization_id, operation, outcome: "invalid_payload", status_code: 400 });
    return Response.json({ error: "invalid_payload", issues: parsed.error.issues.map(i => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
  }
  try {
    const out = await run(supabaseAdmin, auth, parsed.data);
    await audit(supabaseAdmin, { credential_id: auth.credential_id, organization_id: auth.organization_id, business_id: businessId, operation, outcome: out.status < 300 ? "ok" : "rejected", status_code: out.status, record_id: out.record_id ?? null });
    return Response.json(out.body, { status: out.status });
  } catch (e) {
    console.error(`inbound ${operation} failed`, e);
    await audit(supabaseAdmin, { credential_id: auth.credential_id, organization_id: auth.organization_id, business_id: businessId, operation, outcome: "error", status_code: 500, detail: e instanceof Error ? e.message : "error" });
    return Response.json({ error: "operation_failed" }, { status: 500 });
  }
}

export function notSupported(operation: string, reason: string) {
  return Response.json({ error: "not_supported", operation, reason }, { status: 501 });
}
