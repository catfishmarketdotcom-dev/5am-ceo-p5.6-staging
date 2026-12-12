import { describe, test, expect, mock, beforeEach, afterEach } from "bun:test";

let searches = 0;
let modelCalls = 0;
let searchError = null;
let aiError = null;
let modelOutput = {};
mock.module("@mendable/firecrawl-js", () => ({ default: class {
  async search() { searches++; if (searchError) throw searchError; return { web: [{ title: "Real signal", url: "https://example.org/signal", description: "A source" }] }; }
} }));
mock.module("ai", () => ({
  Output: { object: () => ({}) }, NoObjectGeneratedError: { isInstance: () => false },
  generateText: async () => { modelCalls++; if (aiError) throw aiError; return { output: modelOutput, text: typeof modelOutput === "string" ? modelOutput : JSON.stringify(modelOutput), totalUsage: { inputTokens: 10, outputTokens: 20 } }; },
}));
mock.module("./ai-gateway.server", () => ({ createLovableAiGatewayProvider: () => () => ({}) }));

const { matchesPrivateBearer, authorizeBriefCron } = await import("./cron-auth.server");
const { requiresOnboarding, activeAssignment, pausedAgentIds, providerFailure } = await import("./execution");
const { runScout, runScoutForUser } = await import("./scout.server");
const { runSocialSweepForUser, regenerateReplyForMention } = await import("./social.server");
const { generateBriefForUser } = await import("./briefs.server");

const tenant = { organizationId: "00000000-0000-4000-8000-000000000010", businessId: "00000000-0000-4000-8000-000000000001" };
const envNames = ["CRON_SECRET", "LOVABLE_CRON_SECRET", "LOVABLE_CRON_SECRET_PREVIOUS", "FIRECRAWL_API_KEY", "LOVABLE_API_KEY"];
let savedEnv;
beforeEach(() => {
  savedEnv = envNames.map(name => [name, process.env[name]]);
  envNames.forEach(name => delete process.env[name]);
  searches = 0; modelCalls = 0; searchError = null; aiError = null;
});
afterEach(() => { savedEnv.forEach(([name, value]) => { if (value === undefined) delete process.env[name]; else process.env[name] = value; }); });

function fakeClient(settings = [], business = { id: "00000000-0000-4000-8000-000000000001", name: "Test business", sector: "SaaS" }) {
  const writes = [];
  const reads = [];
  const lifecycle = new Map(); // C1: models the existing finish contract for lifecycle read-back.
  const client = { rpc(name, payload) {
    writes.push({ table: name, method: "rpc", payload });
    if (name === "p4_start_execution") { const data = { id: `00000000-0000-4000-8000-0000000000${(0xe1 + lifecycle.size).toString(16)}`, replay: false, status: ["avery", "rhea", "nova"].includes(payload.p_agent) ? "running" : "unavailable" }; lifecycle.set(data.id, data.status); return Promise.resolve({ data, error: null }); }
    if (name === "p4_finish_execution" && lifecycle.get(payload.p_id) === "running") lifecycle.set(payload.p_id, payload.p_status);
    const data = name === "p2_claim_brief" ? { status: "claimed", token: "00000000-0000-4000-8000-000000000002" }
      : name === "p2_commit_brief" ? "00000000-0000-4000-8000-000000000003"
      : name === "p4_start_execution" ? { id: "00000000-0000-4000-8000-0000000000e1", replay: false, status: ["avery", "rhea", "nova"].includes(payload.p_agent) ? "running" : "unavailable" } : null;
    return Promise.resolve({ data, error: null });
  }, from(table) {
    reads.push(table);
    if (table === "agent_executions") { let executionId; const q = { select: () => q, eq: (_k, v) => { executionId = v; return q; }, maybeSingle: () => Promise.resolve({ data: lifecycle.has(executionId) ? { status: lifecycle.get(executionId) } : null, error: null }) }; return q; }
    const data = table === "org_agent_settings" ? settings : table === "org_businesses" ? business
      : table === "organizations" ? { name: "Test", timezone: "UTC" }
      : table === "org_briefs" ? { id: "brief-test" } : table === "org_monitor_keywords" ? [{ keyword: "Test" }] : [];
    const result = { data, error: null };
    const query = { then(resolve) { return Promise.resolve(result).then(resolve); } };
    ["select", "eq", "or", "is", "in", "not", "gte", "order", "limit", "maybeSingle", "single"].forEach(method => query[method] = () => query);
    ["insert", "update", "delete"].forEach(method => query[method] = payload => { writes.push({ table, method, payload }); return query; });
    return query;
  } };
  return { client, writes, reads };
}

describe("Phase 0 security rules", () => {
  test("missing, malformed, incorrect, and public-key cron credentials return 401", async () => {
    process.env['CRON_SECRET'] = "unit-test-private-token";
    for (const value of [null, "Basic invalid", "Bearer", "Bearer wrong", "Bearer two tokens", "Bearer wrong,other"]) {
      const request = new Request("https://example.org/cron", { headers: value ? { authorization: value } : {} });
      expect((await authorizeBriefCron(request))?.status).toBe(401);
    }
    const publicRequest = new Request("https://example.org/cron", { headers: { apikey: "public-test-key" } });
    expect((await authorizeBriefCron(publicRequest))?.status).toBe(401);
  });
  test("valid private cron bearer passes and missing configuration fails closed", async () => {
    const request = new Request("https://example.org/cron", { headers: { authorization: "Bearer unit-test-token" } });
    expect(matchesPrivateBearer(request, "unit-test-token")).toBe(true);
    expect(matchesPrivateBearer(request, undefined)).toBe(false);
    expect((await authorizeBriefCron(request))?.status).toBe(401);
    process.env['CRON_SECRET'] = "unit-test-token";
    expect(await authorizeBriefCron(request)).toBe(null);
  });
  test("missing and incomplete profiles require onboarding, completed profiles do not", () => {
    expect(requiresOnboarding(null)).toBe(true);
    expect(requiresOnboarding({ onboarded_at: null })).toBe(true);
    expect(requiresOnboarding({ onboarded_at: "2026-11-21" })).toBe(false);
  });
  test("Nova is social and Iris is research, including paused alias resolution", () => {
    expect(activeAssignment("Nova", new Set())).toBe("social");
    expect(activeAssignment("Iris", new Set())).toBe("research");
    expect(pausedAgentIds([{ agent: "Nova", enabled: false }]).has("social")).toBe(true);
  });
  test("paused agents and unknown agents cannot receive generated assignments", () => {
    const paused = new Set(["social", "scout"]);
    for (const value of ["Nova", "social", "Rhea", "Scout", "Unknown"]) expect(activeAssignment(value, paused)).toBe(null);
    expect(activeAssignment("Marcus", paused)).toBe("sales");
  });
  test("missing search or AI credentials produce structured errors without external work", async () => {
    const business = { name: "Test", sector: "SaaS" };
    let result = await runScout(business);
    expect(result.success).toBe(false); expect(result.error.code).toBe("MISSING_CONFIG");
    process.env['FIRECRAWL_API_KEY'] = "unit-test-key";
    result = await runScout(business);
    expect(result.success).toBe(false); expect(result.error.code).toBe("MISSING_CONFIG");
    expect(searches).toBe(0); expect(modelCalls).toBe(0);
  });
  test("incomplete business and missing keywords are configuration errors", async () => {
    process.env['FIRECRAWL_API_KEY'] = "unit-test-key"; process.env['LOVABLE_API_KEY'] = "unit-test-key";
    expect((await runScout({ name: "Test", sector: "" })).error.code).toBe("MISSING_CONFIG");
    const { client } = fakeClient([], { name: "", sector: "SaaS" });
    expect((await runSocialSweepForUser(client, "user-test", tenant)).error.code).toBe("MISSING_CONFIG");
    expect(searches).toBe(0);
  });
  test("search, AI, rate-limit, and genuine no-results remain distinct", async () => {
    process.env['FIRECRAWL_API_KEY'] = "unit-test-key"; process.env['LOVABLE_API_KEY'] = "unit-test-key";
    const business = { name: "Test", sector: "SaaS" };
    searchError = { status: 503 }; expect((await runScout(business)).error.code).toBe("SEARCH_FAILED");
    searchError = { status: 429 }; expect((await runScout(business)).error.code).toBe("RATE_LIMITED");
    searchError = null; aiError = new Error("provider failed"); expect((await runScout(business)).error.code).toBe("AI_FAILED");
    aiError = null; modelOutput = { opportunities: [] }; expect((await runScout(business)).status).toBe("no_results");
    expect(providerFailure({ statusCode: 429 }, "AI_FAILED").error.code).toBe("RATE_LIMITED");
  });
  test("paused Scout, Social, replies, and CEO do not call providers or persist work", async () => {
    const { client, writes, reads } = fakeClient([{ agent: "scout", enabled: false }, { agent: "social", enabled: false }, { agent: "ceo", enabled: false }]);
    expect((await runScoutForUser(client, "user-test", tenant)).status).toBe("paused");
    expect((await runSocialSweepForUser(client, "user-test", tenant)).status).toBe("paused");
    expect((await regenerateReplyForMention(client, "user-test", "mention-test", "friendly", tenant)).status).toBe("paused");
    await expect(generateBriefForUser(client, "user-test", tenant)).rejects.toThrow("Avery is paused");
    expect(reads.every(table => table === "org_agent_settings")).toBe(true);
    expect(searches).toBe(0); expect(modelCalls).toBe(0); expect(writes).toHaveLength(0);
  });
  test("brief synthesis excludes paused social reads and generated assignments", async () => {
    process.env['LOVABLE_API_KEY'] = "unit-test-key";
    modelOutput = { summary: "Summary", top_opportunity: "None", biggest_risk: "None", todays_three: [], revenue_snapshot: { forecast: "Unavailable", confidence: "Unavailable", note: "No data" },
      opportunities: [{ title: "Blocked", summary: "Blocked", source_agent: "Nova", score: 50 }],
      tasks: [{ title: "Blocked", detail: "Blocked", agent: "Rhea", priority: 2 }, { title: "Allowed", detail: "A proposal", agent: "CEO", priority: 2 }] };
    const { client, writes, reads } = fakeClient([{ agent: "social", enabled: false }, { agent: "scout", enabled: false }]);
    await generateBriefForUser(client, "user-test", tenant);
    expect(reads.includes("org_mentions")).toBe(false); expect(searches).toBe(0);
    expect(writes.filter(w => w.table === "org_opportunities" && w.method === "insert")).toHaveLength(0);
    const commit = writes.find(w => w.table === "p2_commit_brief" && w.method === "rpc");
    expect(commit?.payload.p_output.opportunities).toHaveLength(0);
    expect(commit?.payload.p_output.tasks).toHaveLength(1); expect(commit?.payload.p_output.tasks[0]?.agent).toBe("ceo");
  });
});