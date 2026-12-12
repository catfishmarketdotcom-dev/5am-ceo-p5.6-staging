import { test, expect, mock, afterAll, spyOn } from "bun:test";
import { z } from "zod";
import {
  timeline, totals, prohibited, limits, take, setCallingTest, probe, denialSnapshot, operationSnapshot,
} from "../../scripts/stage32-b1/network-preload.js";

if (!timeline.includes("javascript network guard installed")) throw new Error("B1 guard missing before imports");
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
const { orchestrate, startExecution, delegateTask, recordExecutionUsage } = await import("./orchestrator.server");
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
      results.push({ name, result: name.startsWith("FINDING") ? "defect reproduced" : "passed", mockAI: totals.ai - before.ai, mockSearch: totals.search - before.search, executions: totals.executions - before.executions, providerEvents: providerLog.length - offset });
    } finally { info.mockRestore(); error.mockRestore(); }
  });
}

b1("G1 denial and provider mocks precede every native import", () => {
  expect(timeline.indexOf("javascript network guard installed")).toBeLessThan(timeline.indexOf("provider mocks installed"));
  expect(timeline.indexOf("provider mocks installed")).toBeLessThan(timeline.indexOf("native runtime modules imported"));
  expect(process.env.LOVABLE_API_KEY).toBe("B1-DUMMY-IN-MEMORY");
  expect(process.env.FIRECRAWL_API_KEY).toBe("B1-DUMMY-IN-MEMORY");
  expect(process.env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
});
b1("G2 HTTP HTTPS redirects TCP TLS DNS UDP WebSocket and Bun clients fail immediately", async () => {
  const http = await import("node:http"), https = await import("node:https"), net = await import("node:net"), tls = await import("node:tls"), dns = await import("node:dns"), dgram = await import("node:dgram"), http2 = await import("node:http2");
  const attempts = [
    () => fetch("https://user:secret@evidence.invalid/private?token=secret", { redirect: "follow" }),
    () => http.get("http://evidence.invalid"), () => https.request("https://evidence.invalid"),
    () => net.connect({ host: "evidence.invalid", port: 443 }), () => new net.Socket().connect(443, "evidence.invalid"),
    () => tls.connect({ host: "evidence.invalid", port: 443 }), () => dns.lookup("evidence.invalid"),
    () => dns.promises.resolve4("evidence.invalid"), () => new dns.Resolver().resolve4("evidence.invalid"),
    () => dgram.createSocket("udp4"), () => http2.connect("https://evidence.invalid"),
    () => new WebSocket("wss://evidence.invalid"), () => Bun.connect({ hostname: "evidence.invalid", port: 443 }),
    () => Bun.udpSocket({ port: 0 }), () => Bun.dns.lookup("evidence.invalid"),
  ];
  for (const fn of attempts) expect(() => probe(fn)).toThrow("B1 denied network");
  expect(denialSnapshot().filter((d) => d.expectedProbe)).toHaveLength(attempts.length);
  expect(JSON.stringify(denialSnapshot())).not.toContain("secret");
  expect(denialSnapshot().every((d) => d.test === "G2 HTTP HTTPS redirects TCP TLS DNS UDP WebSocket and Bun clients fail immediately")).toBe(true);
});
b1("G3 every hard budget aborts at its ceiling and operation log is append-only", () => {
  for (const [name, maximum] of Object.entries(limits)) {
    const counter = { [name]: maximum - 1 };
    take(name, 1, counter); expect(counter[name]).toBe(maximum);
    expect(() => take(name, 1, counter)).toThrow("budget exceeded");
  }
  const snapshot = operationSnapshot(); snapshot.push({ bogus: true });
  expect(operationSnapshot()).not.toContainEqual({ bogus: true });
});
b1("G4 fake ports reject unknown RPC table and query operations", async () => {
  const p = createPort();
  await expect(probe(() => p.client.rpc("unrecognized", {}))).rejects.toThrow("B1 denied database");
  expect(() => probe(() => p.client.from("unrecognized"))).toThrow("B1 denied database");
  expect(() => probe(() => p.client.from("org_mentions").delete())).toThrow("B1 denied database");
  expect(() => probe(() => p.client.from("org_mentions").select("*").delete())).toThrow("B1 denied database");
});
b1("G5 readonly native Bun fetch is blocked by kernel before any network connection", async () => {
  await expect(Bun.fetch("http://127.0.0.1:9")).rejects.toThrow();
  expect(process.env.B1_KERNEL_FENCE).toBe("1");
});
b1("A1 Avery actual brief includes Rhea child Nova read-child and unavailable metadata only", async () => {
  const mention = { organization_id: ORG_A, business_id: A1, platform: "web", snippet: "CEDAR-MENTION-ONLY", status: "new" };
  const p = createPort({ mentions: [mention] });
  const r = await generateBriefForUser(p.client, USER_A, options());
  expect(r.status).toBe("ready");
  const avery = onlyExecution(p, "avery"), rhea = onlyExecution(p, "rhea"), nova = onlyExecution(p, "nova");
  expect(p.executions.size).toBe(8);
  expect(avery.parent_execution_id).toBeNull();
  for (const row of [rhea, nova]) expect(row).toMatchObject({ organization_id: ORG_A, business_id: A1, parent_execution_id: avery.id, status: "success" });
  expect([...p.executions.values()].filter((e) => agentRegistry[e.agent_key].runtime_type === "unavailable").every((e) => e.status === "unavailable")).toBe(true);
  expect(local).toMatchObject({ ai: 2, search: 3, constructs: 1 });
  expect(providerLog.filter((e) => e.kind === "ai").slice(-2).map((e) => e.agent)).toEqual(["rhea", "avery"]);
  expect(p.tables.org_mentions).toHaveLength(1);
  expect(p.tables.org_briefs).toHaveLength(1);
  expect(p.tables.org_tasks[0].delegated_to_agent).toBe("rhea");
  expect(p.executions.size).toBe(8); // task delegation does NOT execute receiver again.
  expect(p.calls.filter((c) => c.name === "p4_record_execution_usage")).toHaveLength(2);
  expect(nova.provider_usage).toEqual({});
  expect(p.calls.find((c) => c.name === "p4_enqueue_integration").payload.p_type).toBe("brief.ready");
});
b1("A2 standalone Rhea saves scoped opportunities and finishes native execution", async () => {
  const p = createPort(); const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(true); measured(r);
  expect(onlyExecution(p, "rhea")).toMatchObject({ parent_execution_id: null, business_id: A1, status: "success" });
  expect(p.tables.org_opportunities[0]).toMatchObject({ organization_id: ORG_A, business_id: A1, source_url: SOURCE });
  expect(local.ai).toBe(1); expect(local.search).toBe(3);
});
b1("A3 standalone Nova searches classifies and stores suggestions without publishing", async () => {
  const p = createPort(); const r = await runSocialSweepForUser(p.client, USER_A, context());
  expect(r.success).toBe(true); measured(r);
  expect(onlyExecution(p, "nova")).toMatchObject({ parent_execution_id: null, status: "success" });
  expect(p.tables.org_mentions).toHaveLength(1);
  expect(p.tables.org_mentions[0]).toMatchObject({ business_id: A1, organization_id: ORG_A, suggested_reply: classification.suggested_reply });
  expect(local.search).toBe(3); expect(local.ai).toBe(1); expect(prohibited.publish).toBe(0);
});
b1("A4 task delegation is permission modeled and Rhea-to-Nova rejected without runtime", async () => {
  const p = createPort();
  const r = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic");
  const before = { ...totals };
  expect((await delegateTask(p.client, r.id, "nova", { title: "Synthetic" })).ok).toBe(false);
  expect(totals).toEqual(before); expect(p.executions.size).toBe(1);
  const a = await startExecution(p.client, { ...context(), trigger: "user" }, "avery", "Synthetic");
  expect((await delegateTask(p.client, a.id, "avery", { title: "Self" })).ok).toBe(false);
  expect(local.ai).toBe(0); expect(local.search).toBe(0);
});
b1("B1 foreign organization and mismatched business rejected before provider work", async () => {
  const p = createPort();
  await expect(requireOrganization(p.client, USER_A, context(B1, ORG_B), "operate")).rejects.toThrow("Organisation access");
  const r = await runScoutForUser(p.client, USER_A, context(B1, ORG_A));
  expect(r.success).toBe(false); expect(p.executions.size).toBe(0); expect(local.ai).toBe(0); expect(local.search).toBe(0);
});
b1("B2 same-org other business allowed and Business Brain never reused", async () => {
  const p = createPort();
  for (const business of [A1, A2]) {
    expect((await requireOrganization(p.client, USER_A, context(business), "operate")).business.id).toBe(business);
    expect((await runScoutForUser(p.client, USER_A, context(business))).success).toBe(true);
  }
  const prompts = providerLog.filter((e) => e.kind === "ai").slice(-2).map((e) => e.prompt);
  expect(prompts[0]).toContain("CEDAR-ONLY"); expect(prompts[0]).not.toContain("SLATE-ONLY");
  expect(prompts[1]).toContain("SLATE-ONLY"); expect(prompts[1]).not.toContain("CEDAR-ONLY");
  expect(new Set(p.tables.org_opportunities.map((o) => o.business_id))).toEqual(new Set([A1, A2]));
});
b1("B3 foreign-org owner uses Quartz context with no Cedar/Slate records", async () => {
  const p = createPort({ actor: USER_B });
  expect((await runScoutForUser(p.client, USER_B, context(B1, ORG_B))).success).toBe(true);
  const prompt = providerLog.filter((e) => e.kind === "ai").at(-1).prompt;
  expect(prompt).toContain("QUARTZ-ONLY"); expect(prompt).not.toContain("CEDAR-ONLY"); expect(prompt).not.toContain("SLATE-ONLY");
  expect(p.tables.org_opportunities.every((o) => o.organization_id === ORG_B && o.business_id === B1)).toBe(true);
});
b1("B4 parent from A1 cannot be attached to A2 or B1", async () => {
  const p = createPort(); const a = await startExecution(p.client, { ...context(), trigger: "user" }, "avery", "Synthetic");
  for (const c of [context(A2), context(B1, ORG_B)]) await expect(startExecution(p.client, { ...c, parentExecutionId: a.id, trigger: "agent" }, "rhea", "Synthetic")).rejects.toThrow("could not be recorded");
  expect(p.executions.size).toBe(1); expect(local.ai).toBe(0);
});
b1("B5 organization role helper allows owner admin manager and denies member viewer unknown", async () => {
  for (const role of ["owner", "admin", "manager"]) expect((await requireOrganization(createPort({ role }).client, USER_A, context(), "operate")).membership.role).toBe(role);
  for (const role of ["member", "viewer", "unknown"]) await expect(requireOrganization(createPort({ role }).client, USER_A, context(), "operate")).rejects.toThrow("role does not permit");
});
b1("B6 Avery selects correct knowledge and mentions for A2 not A1", async () => {
  const p = createPort({ mentions: [{ organization_id: ORG_A, business_id: A1, status: "new", platform: "web", snippet: "CEDAR-SECRET-FIXTURE" }] });
  const r = await generateBriefForUser(p.client, USER_A, options(A2)); expect(r.status).toBe("ready");
  const prompt = providerLog.filter((e) => e.kind === "ai").at(-1).prompt;
  expect(prompt).toContain("SLATE-KNOWLEDGE-ONLY"); expect(prompt).not.toContain("CEDAR-KNOWLEDGE-ONLY"); expect(prompt).not.toContain("CEDAR-SECRET-FIXTURE");
  expect(p.tables.org_briefs.every((b) => b.business_id === A2)).toBe(true);
});

b1("C1 AI timeout retains initiated call and prior successful searches without retry", async () => {
  scenario.aiError = new Error("Synthetic AI timeout");
  const p = createPort(); const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.code).toBe("AI_FAILED");
  expect(r.usage.ai).toMatchObject({ calls: 1, input_tokens: null, output_tokens: null, cost_credits: null });
  expect(r.usage.search).toMatchObject({ attempts: 3, requests: 3, credits: 0.75 });
  expect(local.ai).toBe(1); expect(p.tables.org_opportunities).toHaveLength(0); expect(onlyExecution(p, "rhea").status).toBe("failed");
});
b1("C2 failed Firecrawl timeout counts attempt not successful response", async () => {
  scenario.searchFailAt = 1; const p = createPort(); const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.usage.search).toMatchObject({ attempts: 1, requests: 0, results: 0, credits: null });
  expect(local.search).toBe(1); expect(local.ai).toBe(0);
});
b1("C3 partial search success survives next request failure", async () => {
  scenario.searchFailAt = 2; const r = await runScout({ name: "Synthetic", sector: "synthetic" });
  expect(r.success).toBe(false); expect(r.usage.search).toMatchObject({ attempts: 2, requests: 1, results: 1, credits: 0.25 });
});
b1("C4 invalid structured provider output retains usage and saves no opportunity", async () => {
  scenario.aiText = "not valid output"; const p = createPort(); const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.code).toBe("AI_OUTPUT_INVALID"); measured(r);
  expect(p.tables.org_opportunities).toHaveLength(0); expect(onlyExecution(p, "rhea").status).toBe("failed");
});
b1("C5 post-provider policy-read failure preserves usage", async () => {
  const p = createPort({ fail: { "table:org_agent_settings": { at: 4 } } });
  const r = await runScoutForUser(p.client, USER_A, context()); expect(r.success).toBe(false); measured(r);
  expect(r.error.code).toBe("DATA_FAILED"); expect(p.tables.org_opportunities).toHaveLength(0);
});
b1("C6 opportunity-save returned failure preserves measured usage", async () => {
  const p = createPort({ fail: { "rpc:p2_save_opportunities": {} } });
  const r = await runScoutForUser(p.client, USER_A, context()); expect(r.success).toBe(false); measured(r);
  expect(p.tables.org_opportunities).toHaveLength(0); expect(onlyExecution(p, "rhea").status).toBe("failed");
});
b1("C7 valid empty searches count responses not AI usage or fabricated costs", async () => {
  scenario.searchResponse = { web: [] }; const p = createPort(); const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(true); expect(r.status).toBe("no_results");
  expect(r.usage.search).toMatchObject({ attempts: 3, requests: 3, results: 0, credits: null, cost_status: "unknown" });
  expect(r.usage.ai).toMatchObject({ calls: 0, input_tokens: null, cost_credits: null }); expect(local.ai).toBe(0);
});
b1("C8 unknown provider cost remains unknown and malformed search never successful", async () => {
  scenario.credits = undefined; const r = await runScout({ name: "Synthetic", sector: "synthetic" });
  expect(r.usage.search.credits).toBeNull(); expect(r.usage.search.cost_status).toBe("unknown"); expect(r.usage.ai.cost_credits).toBeNull();
  for (const response of [{ success: false, web: [] }, {}, { web: "bad" }, { web: [null] }]) {
    scenario.searchResponse = response; const bad = await runScout({ name: "Synthetic", sector: "synthetic" });
    expect(bad.success).toBe(false); expect(bad.usage.search).toMatchObject({ attempts: 1, requests: 0 });
  }
});
for (const mode of ["returned", "throw"]) b1(`C9 usage RPC ${mode} error is safe and independent of business outcome`, async () => {
  const p = createPort({ fail: { "rpc:p4_record_execution_usage": { mode } } });
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(true); expect(r.diagnostics.usagePersistence).toEqual({ status: "failed", code: "USAGE_PERSISTENCE_FAILED" });
  expect(onlyExecution(p, "rhea").status).toBe("success");
  expect(JSON.stringify(diagnostics)).not.toContain("B1-SENSITIVE-SYNTHETIC-FAILURE");
  expect(JSON.stringify(diagnostics)).not.toContain("B1-DUMMY-IN-MEMORY");
});
b1("C10 usage persistence failure cannot turn invalid business output into success", async () => {
  scenario.aiText = "invalid"; const p = createPort({ fail: { "rpc:p4_record_execution_usage": {} } });
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.code).toBe("AI_OUTPUT_INVALID"); expect(r.diagnostics.usagePersistence.status).toBe("failed");
});
b1("C11 installed projection strips search attempts and repeated writes replace totals", async () => {
  const p = createPort(); const e = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic");
  const u = usage(); u.search.extra = "unsupported";
  const projected = persistedProviderUsage(u);
  expect(Object.keys(projected.search).sort()).toEqual(["cost_status", "credits", "requests", "results"]);
  expect((await recordExecutionUsage(p.client, e.id, u)).status).toBe("persisted");
  expect((await recordExecutionUsage(p.client, e.id, u)).status).toBe("persisted");
  expect(p.executions.get(e.id).provider_usage.ai.calls).toBe(1);
  u.ai.calls = 2; recordAiResponse(u, { totalUsage: { inputTokens: 123, outputTokens: 45 } }); await recordExecutionUsage(p.client, e.id, u);
  expect(p.executions.get(e.id).provider_usage.ai.calls).toBe(2); expect(p.executions.get(e.id).provider_usage.ai.input_tokens).toBe(246);
});
b1("C12 (resolved in C1) AI projection excludes unsupported AI field; modeled RPC accepts it", async () => {
  const p = createPort(); const e = await startExecution(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic");
  const u = usage(); u.ai.extra = "unsupported";
  expect(persistedProviderUsage(u).ai.extra).toBeUndefined();
  expect((await recordExecutionUsage(p.client, e.id, u)).status).toBe("persisted");
  expect(p.executions.get(e.id).provider_usage.ai).toEqual({ calls: 1, input_tokens: 123, output_tokens: 45, cost_credits: null, cost_status: "unknown" });
});
b1("C13 Nova timeout paths preserve attempts and prior provider usage", async () => {
  scenario.searchFailAt = 1;
  const search = await runSocialSweepForUser(createPort().client, USER_A, context());
  expect(search.success).toBe(false); expect(search.usage.search).toMatchObject({ attempts: 1, requests: 0 });
  reset(); scenario.aiError = new Error("Synthetic Nova AI timeout");
  const p = createPort(); const ai = await runSocialSweepForUser(p.client, USER_A, context());
  expect(ai.success).toBe(false); expect(ai.usage.ai).toMatchObject({ calls: 1, input_tokens: null });
  expect(ai.usage.search).toMatchObject({ attempts: 3, requests: 3, credits: 0.75 });
  expect(p.tables.org_mentions).toHaveLength(0); expect(local.ai).toBe(1);
});
b1("C14 Avery AI timeout records failed lifecycle and no brief", async () => {
  scenario.aiError = new Error("Synthetic Avery AI timeout");
  const p = createPort({ settings: [{ organization_id: ORG_A, business_id: A1, agent: "scout", enabled: false }] });
  await expect(generateBriefForUser(p.client, USER_A, options())).rejects.toThrow("Brief generation failed");
  expect(onlyExecution(p, "avery").status).toBe("failed"); expect(p.tables.org_briefs).toHaveLength(0);
  expect(onlyExecution(p, "avery").provider_usage.ai).toMatchObject({ calls: 1, input_tokens: null, cost_credits: null });
  expect(local.ai).toBe(1); expect(local.search).toBe(0);
});
b1("D1 orchestrator contract failure discards invalid data but retains usage", async () => {
  const p = createPort(); const u = usage();
  const r = await orchestrate(p.client, { ...context(), trigger: "user" }, "rhea", "Synthetic", async () => ({ success: true, status: "success", data: { value: 1 }, usage: u }), { schema: z.object({ value: z.string() }) });
  expect(r.status).toBe("failed"); expect(r.result.success).toBe(false); expect(r.result.usage).toEqual(u); expect(r.result.data).toBeUndefined();
});
b1("D2 Business Brain retrieval failure releases claim before AI and no brief saved", async () => {
  const p = createPort({ fail: { "table:org_business_knowledge": {} } });
  await expect(generateBriefForUser(p.client, USER_A, options())).rejects.toThrow("Brief generation failed");
  expect(local.ai).toBe(0); expect(local.search).toBe(0); expect(p.tables.org_briefs).toHaveLength(0);
  expect(onlyExecution(p, "avery").status).toBe("failed"); expect(p.calls.some((c) => c.name === "p2_release_brief")).toBe(true);
});
b1("D3 mention-save failure retains usage and no mention saved", async () => {
  const p = createPort({ fail: { "table:org_mentions": { at: 2 } } });
  const r = await runSocialSweepForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); measured(r); expect(p.tables.org_mentions).toHaveLength(0); expect(onlyExecution(p, "nova").status).toBe("failed");
});
b1("D4 invalid Nova and Avery outputs are never persisted as valid output", async () => {
  scenario.aiText = "invalid"; const n = createPort();
  expect((await runSocialSweepForUser(n.client, USER_A, context())).success).toBe(false); expect(n.tables.org_mentions).toHaveLength(0);
  const a = createPort({ settings: [{ organization_id: ORG_A, business_id: A1, agent: "scout", enabled: false }] });
  await expect(generateBriefForUser(a.client, USER_A, options())).rejects.toThrow("Brief generation failed");
  expect(a.tables.org_briefs).toHaveLength(0); expect(onlyExecution(a, "avery").status).toBe("failed");
});
b1("D5 (resolved in C1) returned finish error is reported as unconfirmed, never success", async () => {
  const p = createPort({ fail: { "rpc:p4_finish_execution": {} } });
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(onlyExecution(p, "rhea").status).toBe("running");
  expect(r.diagnostics.lifecycle).toEqual({ status: "failed", code: "FINISH_PERSISTENCE_FAILED" });
  expect(r.diagnostics.businessDataSaved).toBe(true);
});
b1("D6 (resolved in C1) thrown finish error after save discloses saved work", async () => {
  const p = createPort({ fail: { "rpc:p4_finish_execution": { mode: "throw" } } });
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(r.error.message).not.toContain("No work was started"); expect(r.error.message).toContain("Results were saved");
  expect(p.tables.org_opportunities).toHaveLength(1); expect(onlyExecution(p, "rhea").status).toBe("running");
});
b1("D7 duplicate idempotency key skips second runtime and provider calls", async () => {
  const p = createPort(); let callbacks = 0;
  const run = () => orchestrate(p.client, { ...context(), trigger: "user", idempotencyKey: "S32-IDEMPOTENCY" }, "rhea", "Synthetic", async () => { callbacks++; return { success: true, status: "success", data: {} }; });
  await run(); const replay = await run();
  expect(callbacks).toBe(1); expect(p.executions.size).toBe(1); expect(replay.result).toBeNull(); expect(local.ai).toBe(0);
});
b1("D8 unknown result never retries and replayed unknown skips runtime", async () => {
  const p = createPort(); const e = await startExecution(p.client, { ...context(), trigger: "user", idempotencyKey: "S32-UNKNOWN" }, "rhea", "Synthetic");
  p.executions.get(e.id).status = "unknown";
  expect(retryAllowed("unknown")).toBe(false); expect(retryAllowed("success")).toBe(false);
  let callbacks = 0;
  const r = await orchestrate(p.client, { ...context(), trigger: "user", idempotencyKey: "S32-UNKNOWN" }, "rhea", "Synthetic", async () => { callbacks++; return { success: true, status: "success", data: {} }; });
  expect(r.status).toBe("unknown"); expect(callbacks).toBe(0);
  await expect(startExecution(p.client, { ...context(), trigger: "retry", retryOf: e.id }, "rhea", "Synthetic")).rejects.toThrow("could not be recorded");
});
b1("D9 (resolved in C1) late provider result after unknown is discarded and not reported as success", async () => {
  const p = createPort();
  scenario.onAi = () => { onlyExecution(p, "rhea").status = "unknown"; };
  const r = await runScoutForUser(p.client, USER_A, context());
  expect(r.success).toBe(false); expect(onlyExecution(p, "rhea").status).toBe("unknown");
  expect(p.tables.org_opportunities).toHaveLength(0); expect(local.ai).toBe(1); expect(retryAllowed("unknown")).toBe(false);
});
b1("D10 recovery pure guard fails closed without executing any recovery handler", () => {
  expect(recoveryAllowed("legacy", "failed", false, "")).toBe(false);
  expect(recoveryAllowed("canonical", "delivering", true, "")).toBe(false);
  expect(recoveryAllowed("canonical", "delivered", false, "evidence supplied")).toBe(false);
  expect(recoveryAllowed("canonical", "failed", true, "receiver evidence")).toBe(true);
  expect(recoveryInput.safeParse({ id: id(901), organizationId: ORG_A, businessId: A1, action: "confirm", note: "Evidence note", evidence: "Receiver evidence" }).success).toBe(true);
  expect(recoveryInput.safeParse({ action: "replay", note: "short" }).success).toBe(false);
});
b1("E1 all exercised native paths have zero prohibited operational side effects", () => {
  expect(prohibited).toEqual(Object.fromEntries(Object.keys(prohibited).map((name) => [name, 0])));
  expect(operationSnapshot().filter((o) => o.kind === "rpc").every((o) => !/^p56_|^p5_|claim_deliver|dispatch/.test(o.name))).toBe(true);
  expect(providerLog.filter((p) => p.kind === "ai").every((p) => ["avery", "rhea", "nova"].includes(p.agent))).toBe(true);
});
afterAll(() => {
  console.log("B1_CASE_RESULTS", JSON.stringify(results));
  console.log("B1_OPERATION_LOG", JSON.stringify(operationSnapshot()));
  console.log("B1_RESOURCE_TOTALS", JSON.stringify({ mock: totals, actualAI: 0, actualSearch: 0, actualNetwork: 0, hostedDatabase: 0, hostedAuth: 0, prohibited }));
});
