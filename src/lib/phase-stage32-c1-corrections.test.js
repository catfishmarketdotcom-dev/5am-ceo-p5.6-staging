// Stage 3.2 C1 regressions. Same kernel + JS fences and strict in-memory fakes as B1; NOT database verification.
import { test, expect, mock, afterAll, spyOn } from "bun:test";
import { z } from "zod";
import {
  timeline, totals, prohibited, limits, take, setCallingTest, probe, denialSnapshot, operationSnapshot,
} from "../../scripts/stage32-b1/network-preload.js";

if (!timeline.includes("javascript network guard installed")) throw new Error("C1 guard missing before imports");
let scenario;
let local;
const results = [];
const providerLog = [];
const diagnostics = [];
function reset() {
  scenario = { aiError: null, aiText: null, searchFailAt: 0, searchResponse: undefined, credits: 0.25, onAi: null };
  local = { ai: 0, search: 0, constructs: 0 };
}
reset();
mock.module("@mendable/firecrawl-js", () => ({ default: class {
  constructor({ apiKey }) {
    if (apiKey !== "B1-DUMMY-IN-MEMORY") throw new Error("B1 refuses non-dummy credential");
    local.constructs++;
  }
  async search(query, options) {
    take("search"); local.search++;
    providerLog.push({ kind: "search", query, options });
    if (local.search === scenario.searchFailAt) throw new Error("Synthetic Firecrawl timeout");
    if (scenario.searchResponse !== undefined) return structuredClone(scenario.searchResponse);
    return { web: [{ title: "Synthetic source", url: SOURCE, description: "Offline fixture" }], ...(scenario.credits === undefined ? {} : { creditsUsed: scenario.credits }) };
  }
} }));
mock.module("ai", () => ({ generateText: async ({ system, prompt }) => {
  take("ai"); local.ai++;
  const agent = system.includes("Rhea") && system.startsWith("You are Rhea") ? "rhea" : system.startsWith("You are Nova") ? "nova" : "avery";
  providerLog.push({ kind: "ai", agent, system, prompt });
  if (scenario.onAi) scenario.onAi();
  if (scenario.aiError) throw scenario.aiError;
  const output = agent === "rhea" ? { opportunities: [opportunity] } : agent === "nova" ? { items: [classification] } : brief;
  take("inputTokens", 123); take("outputTokens", 45);
  return { text: scenario.aiText ?? JSON.stringify(output), totalUsage: { inputTokens: 123, outputTokens: 45 } };
} }));
mock.module("./ai-gateway.server", () => ({ createLovableAiGatewayProvider: (key) => {
  if (key !== "B1-DUMMY-IN-MEMORY") throw new Error("B1 refuses non-dummy Gateway credential");
  return (model) => ({ model, dummy: true });
} }));
timeline.push("provider mocks installed");
const { createPort, id, FIXED_TIME, ORG_A, ORG_B, A1, A2, B1, USER_A, USER_B, context, SOURCE, opportunity, classification, brief } = await import("./stage32-b1/fakes.js");
const { generateBriefForUser } = await import("./briefs.server");
const { runScout, runScoutForUser } = await import("./scout.server");
const { runSocialSweepForUser } = await import("./social.server");
const { orchestrate, startExecution, delegateTask, recordExecutionUsage, finishExecution, executionStillRunning } = await import("./orchestrator.server");
const { requireOrganization } = await import("./organizations.server");
const { createProviderUsage, persistedProviderUsage, recordSearchAttempt, recordSearchResponse, recordAiResponse } = await import("./provider-usage");
const { retryAllowed, agentRegistry } = await import("./agent-registry");
const { recoveryAllowed, recoveryInput } = await import("./automation/contracts");
timeline.push("native runtime modules imported");

const options = (business = A1, organization = ORG_A) => ({ ...context(business, organization), now: new Date(FIXED_TIME) });
const onlyExecution = (port, agent) => [...port.executions.values()].find((e) => e.agent_key === agent);
const usage = () => {
  const u = createProviderUsage(); u.ai.calls = 1;
  recordAiResponse(u, { totalUsage: { inputTokens: 123, outputTokens: 45 } });
  recordSearchAttempt(u); recordSearchResponse(u, { creditsUsed: 0.25 }, 1);
  return u;
};
function measured(result, attempts = 3, successes = 3) {
  expect(result.usage.ai).toMatchObject({ calls: 1, input_tokens: 123, output_tokens: 45, cost_credits: null, cost_status: "unknown" });
  expect(result.usage.search).toMatchObject({ attempts, requests: successes, results: successes, credits: successes * 0.25 });
}
function b1(name, fn) {
  test(name, async () => {
    setCallingTest(name); reset();
    const before = { ...totals }; const offset = providerLog.length;
    const info = spyOn(console, "info").mockImplementation((...args) => diagnostics.push(args));
    const error = spyOn(console, "error").mockImplementation((...args) => diagnostics.push(args));
    try {
      await fn();
      expect(Object.values(prohibited).every((n) => n === 0)).toBe(true);
      results.push({ name, result: "passed", mockAI: totals.ai - before.ai, mockSearch: totals.search - before.search, executions: totals.executions - before.executions, providerEvents: providerLog.length - offset });
    } finally { info.mockRestore(); error.mockRestore(); }
  });
}


const leak = (value) => /B1-SENSITIVE|secret|B1_FAKE_ERROR/.test(JSON.stringify(value));
const scoutPaused = [{ organization_id: ORG_A, business_id: A1, agent: "scout", enabled: false }];
const rpcCount = (p, name) => p.calls.filter((c) => c.name === name).length;

// ---- C12 strict AI usage projection ----
b1("C12-1 supported AI usage fields are projected and persisted exactly", async () => {
  const p = createPort(); const e = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic");
  const u = usage();
  expect(persistedProviderUsage(u).ai).toEqual({ calls: 1, input_tokens: 123, output_tokens: 45, cost_credits: null, cost_status: "unknown" });
  expect((await recordExecutionUsage(p.client, e.id, u)).status).toBe("persisted");
  expect(p.executions.get(e.id).provider_usage.ai).toEqual({ calls: 1, input_tokens: 123, output_tokens: 45, cost_credits: null, cost_status: "unknown" });
});
b1("C12-2 unexpected top-level AI fields are excluded from the RPC payload", async () => {
  const p = createPort(); const e = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic");
  const u = usage(); u.ai.extra = "unsupported"; u.ai.model = "synthetic-model";
  expect((await recordExecutionUsage(p.client, e.id, u)).status).toBe("persisted");
  const sent = p.calls.filter((c) => c.name === "p4_record_execution_usage").at(-1).payload.p_usage;
  expect(Object.keys(sent.ai).sort()).toEqual(["calls", "cost_credits", "cost_status", "input_tokens", "output_tokens"]);
});
b1("C12-3 nested or malformed AI values cannot leak and become unknown", () => {
  const u = usage();
  u.ai.raw = { secret: "provider-response-body" }; u.ai.input_tokens = { nested: 1 }; u.ai.output_tokens = -4; u.ai.cost_credits = "0.1"; u.ai.cost_status = "free";
  const ai = persistedProviderUsage(u).ai;
  expect(ai).toEqual({ calls: 1, input_tokens: null, output_tokens: null, cost_credits: null, cost_status: "unknown" });
  expect(JSON.stringify(ai)).not.toContain("secret");
  u.ai.calls = "many";
  expect("calls" in persistedProviderUsage(u).ai).toBe(false); // omitted, not invented; DB contract owns its default.
});
b1("C12-4 missing optional AI values stay null under the existing contract", () => {
  expect(persistedProviderUsage(createProviderUsage()).ai).toEqual({ calls: 0, input_tokens: null, output_tokens: null, cost_credits: null, cost_status: "unknown" });
});
b1("C12-5 unknown cost remains unknown, never zero", () => {
  const ai = persistedProviderUsage(usage()).ai;
  expect(ai.cost_credits).toBeNull(); expect(ai.cost_status).toBe("unknown");
  const reported = usage(); reported.ai.cost_credits = 0.5; reported.ai.cost_status = "provider_reported";
  expect(persistedProviderUsage(reported).ai).toMatchObject({ cost_credits: 0.5, cost_status: "provider_reported" });
});
b1("C12-6 search accounting projection is unchanged and attempts stay in memory", () => {
  const u = usage(); recordSearchAttempt(u);
  expect(u.search.attempts).toBe(2);
  expect(persistedProviderUsage(u).search).toEqual({ requests: 1, results: 1, credits: 0.25, cost_status: "provider_reported" });
});

// ---- D5 returned finish errors ----
b1("D5-1 finish succeeds: business result and confirmed lifecycle both reported", async () => {
  const p = createPort(); const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(true); expect(r.status).toBe("success");
  expect(r.diagnostics).toMatchObject({ lifecycle: { status: "confirmed" }, businessDataSaved: true, usagePersistence: { status: "persisted" } });
  expect(onlyExecution(p, "rhea").status).toBe("success"); expect(p.tables.org_opportunities).toHaveLength(1);
});
b1("D5-2 returned finish error after save: saved disclosed, lifecycle failed, no success, no retry, safe text", async () => {
  const p = createPort({ fail: { "rpc:p4_finish_execution": {} } });
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.code).toBe("DATA_FAILED"); expect(r.error.message).toContain("Results were saved");
  expect(r.diagnostics.lifecycle).toEqual({ status: "failed", code: "FINISH_PERSISTENCE_FAILED" }); expect(r.diagnostics.businessDataSaved).toBe(true);
  expect(onlyExecution(p, "rhea").status).toBe("running");
  expect(p.tables.org_opportunities).toHaveLength(1); expect(rpcCount(p, "p2_save_opportunities")).toBe(1);
  expect(local).toMatchObject({ ai: 1, search: 3 }); expect(rpcCount(p, "p4_finish_execution")).toBe(1);
  expect(leak(r)).toBe(false); expect(leak(diagnostics)).toBe(false);
});
b1("D5-3 orchestrate reports unknown status, not success, when finish returns an error", async () => {
  const p = createPort({ fail: { "rpc:p4_finish_execution": {} } });
  const run = await orchestrate(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic", async () => ({ success: true, status: "success", data: {} }));
  expect(run.status).toBe("unknown"); expect(run.lifecycle.status).toBe("failed"); expect(run.result.success).toBe(false);
});
b1("D5-4 usage persistence failure stays distinct from finish persistence", async () => {
  const usageOnly = createPort({ fail: { "rpc:p4_record_execution_usage": {} } });
  const a = await runScoutForUser(usageOnly.client, USER_A, context());
  expect(a.success).toBe(true); expect(a.diagnostics.usagePersistence.status).toBe("failed"); expect(a.diagnostics.lifecycle.status).toBe("confirmed");
  reset();
  const both = createPort({ fail: { "rpc:p4_record_execution_usage": {}, "rpc:p4_finish_execution": {} } });
  const b = await runScoutForUser(both.client, USER_A, context());
  expect(b.success).toBe(false); expect(b.diagnostics.usagePersistence).toEqual({ status: "failed", code: "USAGE_PERSISTENCE_FAILED" });
  expect(b.diagnostics.lifecycle).toEqual({ status: "failed", code: "FINISH_PERSISTENCE_FAILED" });
});
b1("D5-5 failed lifecycle read-back fails closed as unconfirmed", async () => {
  const p = createPort({ fail: { "table:agent_executions": { at: 1 } } });
  const run = await orchestrate(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic", async () => ({ success: true, status: "success", data: {} }));
  expect(run.lifecycle).toEqual({ status: "unconfirmed", code: "FINISH_UNCONFIRMED" }); expect(run.status).toBe("unknown"); expect(run.result.success).toBe(false);
});
b1("D5-6 Avery brief saved with failed finish: no delegation or integration intent follows", async () => {
  const p = createPort({ settings: scoutPaused, fail: { "rpc:p4_finish_execution": { at: 3 } } });
  const r = await generateBriefForUser(p.client, USER_A, options());
  expect(r.status).toBe("ready"); expect(r.lifecycle).toEqual({ status: "failed", code: "FINISH_PERSISTENCE_FAILED" });
  expect(p.tables.org_briefs).toHaveLength(1); expect(rpcCount(p, "p2_commit_brief")).toBe(1);
  expect(rpcCount(p, "p4_delegate_task")).toBe(0); expect(rpcCount(p, "p4_enqueue_integration")).toBe(0);
});

// ---- D6 thrown finish errors ----
b1("D6-1 finish throws before business persistence: original failure stage reported", async () => {
  scenario.searchFailAt = 1;
  const p = createPort({ fail: { "rpc:p4_finish_execution": { mode: "throw" } } });
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.code).toBe("SEARCH_FAILED"); expect(r.error.message).not.toContain("No work was started");
  expect(r.diagnostics.lifecycle.status).toBe("failed"); expect(r.diagnostics.businessDataSaved).toBeUndefined();
  expect(p.tables.org_opportunities).toHaveLength(0);
});
b1("D6-2 finish throws after opportunity persistence: saved work disclosed", async () => {
  const p = createPort({ fail: { "rpc:p4_finish_execution": { mode: "throw" } } });
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.message).toContain("Results were saved"); expect(r.error.message).not.toContain("No work was started");
  expect(r.diagnostics).toMatchObject({ businessDataSaved: true, lifecycle: { status: "failed", code: "FINISH_PERSISTENCE_FAILED" } });
  expect(p.tables.org_opportunities).toHaveLength(1); expect(leak(r)).toBe(false);
});
b1("D6-3 thrown finish whose write actually landed is confirmed by read-back", async () => {
  const p = createPort();
  const e = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic");
  const rpc = p.client.rpc; p.client.rpc = async (name, payload) => { const out = await rpc(name, payload); if (name === "p4_finish_execution") throw new Error("B1-SENSITIVE-SYNTHETIC-FAILURE"); return out; };
  expect(await finishExecution(p.client, e.id, "success", "ok", null)).toEqual({ status: "confirmed" });
});
b1("D6-4 repeated handling creates no duplicate opportunities and no provider replay", async () => {
  const p = createPort({ fail: { "rpc:p4_finish_execution": { mode: "throw" } } });
  await runScoutForUser(p.client, USER_A, context());
  expect(rpcCount(p, "p2_save_opportunities")).toBe(1); expect(p.tables.org_opportunities).toHaveLength(1); expect(local.ai).toBe(1);
});
b1("D6-5 start failure still reports no work started", async () => {
  const p = createPort({ fail: { "rpc:p4_start_execution": {} } });
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.message).toContain("No work was started"); expect(local.ai + local.search).toBe(0);
});
b1("D6-6 normal Rhea AI failure keeps failed lifecycle", async () => {
  scenario.aiError = new Error("Synthetic Rhea AI timeout");
  const p = createPort(); const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.code).toBe("AI_FAILED"); expect(r.diagnostics.lifecycle.status).toBe("confirmed");
  expect(onlyExecution(p, "rhea").status).toBe("failed"); expect(p.tables.org_opportunities).toHaveLength(0);
});

// ---- D9 late provider result after unknown ----
b1("D9-1 provider returns while running: normal success remains possible", async () => {
  const p = createPort(); const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(true); expect(onlyExecution(p, "rhea").status).toBe("success");
});
b1("D9-2 Rhea late result is not committed and caller sees unknown, not success", async () => {
  const p = createPort(); scenario.onAi = () => { onlyExecution(p, "rhea").status = "unknown"; };
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.message).toContain("unknown outcome");
  expect(r.diagnostics).toMatchObject({ lateResultDiscarded: true, businessDataSaved: false, lifecycle: { status: "superseded", stored: "unknown" } });
  expect(p.tables.org_opportunities).toHaveLength(0); expect(rpcCount(p, "p2_save_opportunities")).toBe(0);
  expect(onlyExecution(p, "rhea").status).toBe("unknown");
});
b1("D9-3 Nova late result creates no mentions", async () => {
  const p = createPort(); scenario.onAi = () => { onlyExecution(p, "nova").status = "unknown"; };
  const r = await runSocialSweepForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.diagnostics.lateResultDiscarded).toBe(true);
  expect(p.tables.org_mentions).toHaveLength(0); expect(onlyExecution(p, "nova").status).toBe("unknown");
});
b1("D9-4 Avery late result creates no brief, tasks, delegation or integration intent", async () => {
  const p = createPort({ settings: scoutPaused }); scenario.onAi = () => { onlyExecution(p, "avery").status = "unknown"; };
  await expect(generateBriefForUser(p.client, USER_A, options())).rejects.toThrow("unknown outcome");
  expect(p.tables.org_briefs).toHaveLength(0); expect(p.tables.org_tasks).toHaveLength(0);
  expect(rpcCount(p, "p2_commit_brief")).toBe(0); expect(rpcCount(p, "p4_delegate_task")).toBe(0); expect(rpcCount(p, "p4_enqueue_integration")).toBe(0);
  expect(rpcCount(p, "p2_release_brief")).toBe(1); expect(onlyExecution(p, "avery").status).toBe("unknown");
});
b1("D9-5 late completion attempt never turns unknown into success", async () => {
  const p = createPort();
  const run = await orchestrate(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic", async (execId) => { p.executions.get(execId).status = "unknown"; return { success: true, status: "success", data: {} }; });
  expect(run.status).toBe("unknown"); expect(run.lifecycle).toEqual({ status: "superseded", stored: "unknown" });
  expect(run.result.success).toBe(false); expect([...p.executions.values()][0].status).toBe("unknown");
});
b1("D9-6 eligibility check fails closed when the lifecycle cannot be read", async () => {
  const p = createPort({ fail: { "table:agent_executions": {} } });
  const e = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic");
  expect(await executionStillRunning(p.client, e.id)).toBe(false);
  expect(await executionStillRunning(createPort().client, id(999))).toBe(false);
});
b1("D9-7 replayed unknown stays non-retryable; failed retry behaviour unchanged", async () => {
  const p = createPort(); const e = await startExecution(p.client, { ...context(), trigger: "user", idempotencyKey: "S32-C1-UNKNOWN" }, "rhea", "Synthetic");
  p.executions.get(e.id).status = "unknown"; let callbacks = 0;
  const replay = await orchestrate(p.client, { ...context(), trigger: "user", idempotencyKey: "S32-C1-UNKNOWN" }, "rhea", "Synthetic", async () => { callbacks++; return { success: true, status: "success", data: {} }; });
  expect(replay.status).toBe("unknown"); expect(replay.result).toBeNull(); expect(callbacks).toBe(0);
  expect(retryAllowed("unknown")).toBe(false); expect(retryAllowed("failed")).toBe(true);
  await expect(startExecution(p.client, { ...context(), trigger: "retry", retryOf: e.id }, "rhea", "Synthetic")).rejects.toThrow("could not be recorded");
  const f = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic"); p.executions.get(f.id).status = "failed";
  expect((await startExecution(p.client, { ...context(), trigger: "retry", retryOf: f.id }, "rhea", "Synthetic")).status).toBe("running");
});
b1("D9-8 repeated and concurrent late completion attempts stay safe in memory (not a DB locking proof)", async () => {
  const p = createPort(); const e = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic");
  p.executions.get(e.id).status = "unknown";
  const outcomes = await Promise.all([1, 2, 3].map(() => finishExecution(p.client, e.id, "success", "late", null)));
  expect(outcomes.every((o) => o.status === "superseded" && o.stored === "unknown")).toBe(true);
  expect(p.executions.get(e.id).status).toBe("unknown");
  reset(); const q = createPort(); scenario.onAi = () => { for (const row of q.executions.values()) if (row.agent_key === "rhea") row.status = "unknown"; };
  const rs = await Promise.all([runScoutForUser(q.client, USER_A, context()), runScoutForUser(q.client, USER_A, context())]);
  expect(rs.every((r) => !r.success)).toBe(true); expect(q.tables.org_opportunities).toHaveLength(0);
});
b1("C1-E all C1 paths keep prohibited operational side effects at zero", () => {
  expect(prohibited).toEqual(Object.fromEntries(Object.keys(prohibited).map((name) => [name, 0])));
  expect(operationSnapshot().filter((o) => o.kind === "rpc").every((o) => !/^p56_|^p5_|claim_deliver|dispatch/.test(o.name))).toBe(true);
});
afterAll(() => {
  console.log("C1_CASE_RESULTS", JSON.stringify(results));
  console.log("C1_RESOURCE_TOTALS", JSON.stringify({ mock: totals, actualAI: 0, actualSearch: 0, actualNetwork: 0, hostedDatabase: 0, hostedAuth: 0, prohibited }));
});
