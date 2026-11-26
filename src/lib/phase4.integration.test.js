/** Live orchestration checks: one organisation, two businesses. Fixtures are additive and labelled P4. */
import { test, expect, beforeAll } from "bun:test";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createClient } from "@supabase/supabase-js";

const session = JSON.parse(readFileSync(process.env['P4_SESSION_PATH'] ?? `${homedir()}/.cache/lovable-auth/session.json`, "utf8"));
const url = process.env['VITE_SUPABASE_URL']; const key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
if (!url || !key) throw new Error("P4 tests need backend env");
const c = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.session.access_token}` } } });
const uid = session.session.user.id;
const ok = (r, m) => { if (r.error) throw new Error(`${m}: ${r.error.code} ${r.error.message}`); return r.data; };
let org, A, B, avery;
const start = (business, agent, trigger, extra = {}) => c.rpc("p4_start_execution", { p_org: org, p_business: business, p_agent: agent, p_trigger: trigger, ...extra });

beforeAll(async () => {
  org = ok(await c.rpc("p2_create_organization", { p_name: "P4 Orchestration Org", p_timezone: "UTC" }), "org");
  const b = ok(await c.from("org_businesses").insert([{ organization_id: org, user_id: uid, name: "P4 Business A", sector: "SaaS" }, { organization_id: org, user_id: uid, name: "P4 Business B", sector: "Retail" }]).select("id,name"), "biz");
  A = b.find(x => x.name.endsWith("A")).id; B = b.find(x => x.name.endsWith("B")).id;
  ok(await c.from("org_agent_settings").insert({ organization_id: org, business_id: A, user_id: uid, agent: "scout", enabled: false }), "pause");
  avery = ok(await start(A, "avery", "user", { p_idempotency_key: `p4-${Date.now()}` }), "avery");
});

test("all eight agents are registered in the database", async () => {
  expect(ok(await c.from("agent_registry").select("agent_key").order("agent_key"), "reg").map(r => r.agent_key)).toEqual(["avery", "elena", "iris", "juno", "marcus", "nova", "rhea", "theo"]);
});
test("Avery starts a running native execution", () => expect(avery.status).toBe("running"));
test("same idempotency key replays instead of creating a second run", async () => {
  const k = `p4-idem-${Date.now()}`;
  const first = ok(await start(B, "avery", "user", { p_idempotency_key: k }), "1");
  const second = ok(await start(B, "avery", "user", { p_idempotency_key: k }), "2");
  expect(second).toMatchObject({ id: first.id, replay: true });
});
test("unimplemented agent is recorded unavailable, not executed", async () => {
  const r = ok(await start(A, "iris", "agent", { p_parent: avery.id }), "iris");
  expect(r).toMatchObject({ status: "unavailable", error_code: "NOT_IMPLEMENTED" });
  const ev = ok(await c.from("agent_events").select("kind").eq("from_execution_id", r.id), "ev");
  expect(ev.map(e => e.kind)).toContain("unavailable");
});
test("agent paused for business A yields a paused run in A", async () => {
  expect(ok(await start(A, "rhea", "agent", { p_parent: avery.id }), "rhea").status).toBe("paused");
});
test("the same agent is not paused in business B", async () => {
  const b = ok(await start(B, "avery", "user"), "bAvery");
  expect(ok(await start(B, "rhea", "agent", { p_parent: b.id }), "bRhea").status).toBe("running");
});
test("a parent run from business A cannot be used in business B", async () => {
  expect((await start(B, "theo", "agent", { p_parent: avery.id })).error?.code).toBe("42501");
});
test("delegation back to an ancestor is rejected as a loop", async () => {
  const nova = ok(await start(A, "nova", "agent", { p_parent: avery.id }), "nova");
  expect(ok(await start(A, "avery", "agent", { p_parent: nova.id }), "loop")).toMatchObject({ status: "rejected", error_code: "DELEGATION_LOOP" });
});
test("delegation to a paused agent is rejected", async () => {
  expect((await c.rpc("p4_delegate_task", { p_execution: avery.id, p_to_agent: "rhea", p_title: "P4 blocked" })).error?.message).toMatch(/paused/);
});
test("an agent without delegate permission cannot delegate", async () => {
  const nova = ok(await start(A, "nova", "agent", { p_parent: avery.id, p_input: "perm" }), "nova2");
  expect((await c.rpc("p4_delegate_task", { p_execution: nova.id, p_to_agent: "theo", p_title: "P4 x" })).error?.message).toMatch(/may not delegate/);
});
test("Avery delegates a task to Theo with a full audit trail", async () => {
  const id = ok(await c.rpc("p4_delegate_task", { p_execution: avery.id, p_to_agent: "theo", p_title: "P4 delegated task", p_priority: 2 }), "del");
  const t = ok(await c.from("org_tasks").select("status,agent,delegated_by_agent,delegated_to_agent,source_execution_id,business_id").eq("id", id).single(), "task");
  expect(t).toEqual({ status: "pending", agent: "operations", delegated_by_agent: "avery", delegated_to_agent: "theo", source_execution_id: avery.id, business_id: A });
  expect(ok(await c.from("agent_events").select("kind").eq("from_execution_id", avery.id).eq("kind", "delegation"), "ev").length).toBeGreaterThan(0);
});
test("finishing records duration, cost and reports back to the parent", async () => {
  const nova = ok(await start(A, "nova", "agent", { p_parent: avery.id, p_input: "finish" }), "n3");
  ok(await c.rpc("p4_finish_execution", { p_id: nova.id, p_status: "failed", p_error: "AI_FAILED", p_cost: 0.002 }), "fin");
  const row = ok(await c.from("agent_executions").select("status,duration_ms,estimated_cost,completed_at").eq("id", nova.id).single(), "row");
  expect(row.status).toBe("failed"); expect(row.duration_ms).not.toBeNull(); expect(Number(row.estimated_cost)).toBe(0.002);
  expect(ok(await c.from("agent_events").select("kind").eq("from_execution_id", nova.id).eq("kind", "failure"), "ev").length).toBe(1);
});
test("a retry links to the original run", async () => {
  const first = ok(await start(B, "avery", "user"), "f");
  ok(await c.rpc("p4_finish_execution", { p_id: first.id, p_status: "failed", p_error: "AI_FAILED" }), "ff");
  const retry = ok(await start(B, "avery", "retry", { p_retry_of: first.id }), "r");
  expect(ok(await c.from("agent_executions").select("retry_of,trigger_type").eq("id", retry.id).single(), "rr")).toEqual({ retry_of: first.id, trigger_type: "retry" });
});
test("runs in business A are never returned when filtering for business B", async () => {
  const rows = ok(await c.from("agent_executions").select("id").eq("organization_id", org).eq("business_id", B), "b");
  expect(rows.map(r => r.id)).not.toContain(avery.id);
});
test("unapproved integration events are refused", async () => {
  const b = ok(await start(B, "avery", "user", { p_input: "int" }), "i");
  ok(await c.rpc("p4_finish_execution", { p_id: b.id, p_status: "success" }), "s");
  expect((await c.rpc("p4_enqueue_integration", { p_execution: b.id, p_type: "send.email" })).error).not.toBeNull();
  expect((await c.rpc("p4_enqueue_integration", { p_execution: b.id, p_type: "brief.ready" })).error).toBeNull();
});
test("retention purge is not callable by members", async () => {
  expect((await c.rpc("p4_purge_executions", { p_days: 30 })).error).not.toBeNull();
});
