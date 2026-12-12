// Strict test-only ports. This is a model of RPC responses, NOT SQL/RLS verification.
import { take, logOperation, forbid } from "../../../scripts/stage32-b1/network-preload.js";
import { agentRegistry, delegationAllowed } from "../agent-registry";

export const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const FIXED_TIME = "2401-01-01T08:00:00.000Z";
export const ORG_A = id(10), ORG_B = id(20), A1 = id(101), A2 = id(102), B1 = id(201), USER_A = id(1), USER_B = id(2);
export const context = (business = A1, organization = ORG_A) => ({ organizationId: organization, businessId: business });
export const SOURCE = "https://evidence.invalid/s32/signal-1";
export const opportunity = { title: "Synthetic next step", summary: "Offline evidence only", source_url: SOURCE, score: 80, category: "market_signal" };
export const classification = { external_url: SOURCE, sentiment: "neutral", intent: "question", urgency: 2, score: 70, summary: "Synthetic mention", suggested_reply: "Synthetic offline draft. Never publish." };
export const brief = {
  summary: "Synthetic executive brief", top_opportunity: "Offline verification", biggest_risk: "No actual customer data",
  todays_three: [1, 2, 3].map((n) => ({ title: `Synthetic priority ${n}`, detail: "Test only" })),
  revenue_snapshot: { forecast: "unknown", confidence: "unknown", note: "Synthetic" },
  opportunities: [], tasks: [{ title: "Synthetic scout task", detail: "Offline only", agent: "scout", priority: 2 }],
};

export function createPort(config = {}) {
  let serial = 500, policyReads = 0;
  const calls = [];
  const tables = {
    organizations: [
      { id: ORG_A, name: "S32 Offline Verification A", status: "active", timezone: "UTC" },
      { id: ORG_B, name: "S32 Offline Verification B", status: "active", timezone: "UTC" },
    ],
    organization_memberships: [
      { organization_id: ORG_A, user_id: USER_A, role: config.role ?? "owner", status: "active" },
      { organization_id: ORG_B, user_id: USER_B, role: "owner", status: "active" },
    ],
    org_businesses: [
      { id: A1, organization_id: ORG_A, name: "S32 Cedar Workshop", sector: "synthetic cedar", goals: [], constraints: "CEDAR-ONLY", archived_at: null },
      { id: A2, organization_id: ORG_A, name: "S32 Slate Workshop", sector: "synthetic slate", goals: [], constraints: "SLATE-ONLY", archived_at: null },
      { id: B1, organization_id: ORG_B, name: "S32 Quartz Workshop", sector: "synthetic quartz", goals: [], constraints: "QUARTZ-ONLY", archived_at: null },
    ],
    org_business_knowledge: [
      { organization_id: ORG_A, business_id: A1, title: "Cedar knowledge", kind: "fact", content: "CEDAR-KNOWLEDGE-ONLY", url: null },
      { organization_id: ORG_A, business_id: A2, title: "Slate knowledge", kind: "fact", content: "SLATE-KNOWLEDGE-ONLY", url: null },
    ],
    org_agent_settings: structuredClone(config.settings ?? []),
    org_monitor_keywords: [
      { organization_id: ORG_A, business_id: A1, keyword: "S32-CEDAR", kind: "brand" },
      { organization_id: ORG_A, business_id: A2, keyword: "S32-SLATE", kind: "brand" },
      { organization_id: ORG_B, business_id: B1, keyword: "S32-QUARTZ", kind: "brand" },
    ],
    org_mentions: structuredClone(config.mentions ?? []), org_opportunities: [], org_tasks: [], org_briefs: [],
  };
  const executions = new Map();
  const actor = config.actor ?? USER_A;
  function record(op) { const value = structuredClone(op); calls.push(value); logOperation(value); }
  function failure(key, count) {
    const rule = config.fail?.[key];
    if (!rule || (rule.at && rule.at !== count)) return null;
    if (rule.mode === "throw") throw new Error("B1-SENSITIVE-SYNTHETIC-FAILURE");
    return { data: null, error: { code: "B1_FAKE_ERROR", message: "B1-SENSITIVE-SYNTHETIC-FAILURE" } };
  }
  function role(org) { return tables.organization_memberships.find((m) => m.organization_id === org && m.user_id === actor && m.status === "active")?.role; }
  function scope(org, business) {
    if (!["owner", "admin", "manager"].includes(role(org)) || !tables.org_businesses.some((b) => b.id === business && b.organization_id === org && !b.archived_at)) throw new Error("B1 modeled scope denial");
  }
  const success = (data = null) => ({ data: structuredClone(data), error: null });
  async function rpc(name, payload) {
    record({ kind: "rpc", name, payload });
    const allowed = ["p4_reconcile_stale_executions", "p4_start_execution", "p4_finish_execution", "p4_record_execution_usage", "p4_delegate_task", "p4_enqueue_integration", "p2_reserve_agent", "p2_finish_agent", "p2_log_agent", "p2_claim_brief", "p2_release_brief", "p2_commit_brief", "p2_save_opportunities"];
    if (!allowed.includes(name)) forbid("database");
    const fail = failure(`rpc:${name}`, calls.filter((c) => c.name === name).length);
    if (fail) return fail;
    try {
      if (name === "p4_reconcile_stale_executions") { scope(payload.p_org, payload.p_business); return success(0); }
      if (name === "p4_start_execution") {
        scope(payload.p_org, payload.p_business);
        const reg = agentRegistry[payload.p_agent];
        if (!reg) throw new Error("B1 unknown agent");
        const previous = [...executions.values()].find((e) => payload.p_idempotency_key && e.business_id === payload.p_business && e.idempotency_key === payload.p_idempotency_key);
        if (previous) return success({ id: previous.id, status: previous.status, replay: true });
        const parent = payload.p_parent ? executions.get(payload.p_parent) : null;
        if (payload.p_parent && (!parent || parent.organization_id !== payload.p_org || parent.business_id !== payload.p_business)) throw new Error("B1 modeled parent mismatch");
        if (payload.p_retry_of && executions.get(payload.p_retry_of)?.status === "unknown") throw new Error("B1 modeled unknown retry denial");
        take("executions");
        const row = { id: id(serial++), organization_id: payload.p_org, business_id: payload.p_business, agent_key: payload.p_agent,
          parent_execution_id: payload.p_parent, status: reg.runtime_type === "native" ? "running" : "unavailable", provider_usage: {},
          idempotency_key: payload.p_idempotency_key, depth: parent ? parent.depth + 1 : 0, chain: parent ? [...parent.chain, parent.agent_key] : [] };
        executions.set(row.id, row);
        return success({ id: row.id, status: row.status, replay: false });
      }
      if (["p4_finish_execution", "p4_record_execution_usage", "p4_delegate_task", "p4_enqueue_integration"].includes(name)) {
        const row = executions.get(payload.p_id ?? payload.p_execution);
        if (!row) throw new Error("B1 modeled missing execution");
        scope(row.organization_id, row.business_id);
        if (name === "p4_finish_execution") {
          if (row.status === "running") row.status = payload.p_status;
          return success();
        }
        if (name === "p4_record_execution_usage") {
          const u = payload.p_usage;
          if (Object.keys(u).some((k) => !["ai", "search"].includes(k)) || Object.keys(u.ai).some((k) => !["calls", "input_tokens", "output_tokens", "cost_credits", "cost_status"].includes(k)) || Object.keys(u.search).some((k) => !["requests", "results", "credits", "cost_status"].includes(k))) throw new Error("B1 modeled usage unsupported field");
          row.provider_usage = structuredClone(u); // 0018 replacement, not accumulation.
          return success();
        }
        if (name === "p4_delegate_task") {
          if (!["running", "success"].includes(row.status) || !agentRegistry[row.agent_key].required_permissions.includes("delegate") || !delegationAllowed(row.chain, row.agent_key, payload.p_to_agent, row.depth)) throw new Error("B1 modeled delegate denial");
          const recipient = agentRegistry[payload.p_to_agent];
          if (!recipient || tables.org_agent_settings.some((s) => s.agent === recipient.role_id && s.enabled === false)) throw new Error("B1 modeled receiver pause");
          const task = tables.org_tasks.find((t) => t.id === payload.p_task && t.business_id === row.business_id && t.organization_id === row.organization_id);
          if (!task) return success(null);
          task.delegated_to_agent = payload.p_to_agent;
          return success(task.id);
        }
        if (row.status !== "success") throw new Error("B1 modeled enqueue non-success");
        return success(id(serial++)); // in-memory intent only, NEVER delivery/claim.
      }
      const business = tables.org_businesses.find((b) => b.id === payload.p_business);
      if (!business) throw new Error("B1 modeled business missing");
      scope(business.organization_id, business.id);
      if (name === "p2_reserve_agent") return success({ allowed: true, token: id(301), nextAllowedAt: "2401-01-01T09:00:00.000Z", lastStartedAt: FIXED_TIME, serverNow: FIXED_TIME });
      if (name === "p2_claim_brief") return success({ status: "claimed", token: id(302) });
      if (name === "p2_commit_brief") {
        const bid = id(serial++);
        tables.org_briefs.push({ id: bid, organization_id: business.organization_id, business_id: business.id, ...structuredClone(payload.p_output) });
        for (const t of payload.p_output.tasks) tables.org_tasks.push({ id: id(serial++), organization_id: business.organization_id, business_id: business.id, brief_id: bid, generated_key: "synthetic-key", ...t });
        for (const o of payload.p_output.opportunities) tables.org_opportunities.push({ organization_id: business.organization_id, business_id: business.id, brief_id: bid, ...o });
        return success(bid);
      }
      if (name === "p2_save_opportunities") {
        tables.org_opportunities.push(...payload.p_items.map((o) => ({ ...structuredClone(o), organization_id: business.organization_id, business_id: business.id })));
        return success({ inserted: payload.p_items.length, updated: 0 });
      }
      return success(); // Explicitly allowed finish/log/release, logged above.
    } catch (error) { return { data: null, error: { message: error.message } }; }
  }
  function from(table) {
    // agent_executions is a read-only view of the modeled lifecycle map (C1 read-back / eligibility checks).
    if (!(table in tables) && table !== "agent_executions") forbid("database");
    const methods = [], filters = [];
    let single = false, inserted = null, countLimit;
    const query = {};
    let proxy;
    for (const name of ["select", "eq", "or", "is", "in", "not", "gte", "order", "limit", "maybeSingle", "single", "insert"]) {
      query[name] = (...args) => {
        methods.push({ name, args: structuredClone(args) });
        if (["eq", "or", "is", "in", "not", "gte"].includes(name)) filters.push({ name, args });
        if (["single", "maybeSingle"].includes(name)) single = true;
        if (name === "insert") inserted = args[0];
        if (name === "limit") countLimit = args[0];
        return proxy;
      };
    }
    query.then = (resolve, reject) => Promise.resolve().then(() => {
      record({ kind: "table", table, methods });
      if (table === "org_agent_settings") policyReads++;
      const fail = failure(`table:${table}`, table === "org_agent_settings" ? policyReads : calls.filter((c) => c.table === table).length);
      if (fail) return fail;
      if (inserted) {
        if (table !== "org_mentions") throw new Error(`B1 unrecognized insert: ${table}`);
        for (const row of inserted) scope(row.organization_id, row.business_id);
        tables[table].push(...structuredClone(inserted));
        return success();
      }
      let rows = (table === "agent_executions" ? [...executions.values()] : tables[table]).filter((row) => role(row.organization_id ?? (table === "organizations" ? row.id : null)));
      for (const { name, args: [key, value, extra] } of filters) {
        if (name === "eq" || name === "is") rows = rows.filter((r) => r[key] === value);
        if (name === "in") rows = rows.filter((r) => value.includes(r[key]));
        if (name === "not") rows = rows.filter((r) => value === "is" && extra === null ? r[key] != null : true);
        if (name === "or") {
          const match = /^business_id\.is\.null,business_id\.eq\.([0-9a-f-]+)$/.exec(key);
          if (!match) throw new Error("B1 unknown OR expression");
          rows = rows.filter((r) => r.business_id === null || r.business_id === match[1]);
        }
        if (name === "gte") throw new Error("B1 cooldown reuse path not configured");
      }
      if (countLimit !== undefined) rows = rows.slice(0, countLimit);
      return success(single ? rows[0] ?? null : rows);
    }).then(resolve, reject);
    proxy = new Proxy(query, { get(target, key) {
      if (key in target || typeof key !== "string") return target[key];
      return () => forbid("database");
    } });
    return proxy;
  }
  return { client: { rpc, from }, calls, tables, executions, policyReads: () => policyReads };
}
