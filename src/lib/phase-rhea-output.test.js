import { describe, test, expect, mock, beforeEach, afterEach } from "bun:test";
import { z } from "zod";

let aiText = "{}";
let aiError = null;
let searchCredits;
let searchCalls = 0;
let aiCalls = 0;
let searchFailureAt = 0;
let searchResponse;
mock.module("@mendable/firecrawl-js", () => ({
  default: class {
    async search() {
      searchCalls++;
      if (searchCalls === searchFailureAt) throw new Error("Mock search timeout");
      if (searchResponse !== undefined) return searchResponse;
      return {
        web: [{ title: "Real signal", url: "https://example.org/signal", description: "A source" }],
        ...(searchCredits === undefined ? {} : { creditsUsed: searchCredits }),
      };
    }
  },
}));
mock.module("ai", () => ({
  generateText: async () => {
    aiCalls++;
    if (aiError) throw aiError;
    return { text: aiText, totalUsage: { inputTokens: 123, outputTokens: 45 } };
  },
}));
mock.module("./ai-gateway.server", () => ({ createLovableAiGatewayProvider: () => () => ({}) }));

const { normalizeStructuredOutput, StructuredOutputError } = await import("./structured-output");
const { runScout, runScoutForUser } = await import("./scout.server");
const { runSocialSweepForUser } = await import("./social.server");

const business = { name: "IAM.ng", sector: "SaaS", goals: ["Grow revenue"] };
const validItem = { title: "Real opportunity", summary: "A useful next step", source_url: "https://example.org/signal", score: 80, category: "market_signal" };
const schema = z.object({ opportunities: z.array(z.object({ title: z.string(), source_url: z.string(), score: z.number() })) });
const envNames = ["FIRECRAWL_API_KEY", "LOVABLE_API_KEY"];
let savedEnv;

beforeEach(() => {
  savedEnv = envNames.map(name => [name, process.env[name]]);
  process.env['FIRECRAWL_API_KEY'] = "unit-test-key";
  process.env['LOVABLE_API_KEY'] = "unit-test-key";
  aiText = JSON.stringify({ opportunities: [validItem] });
  aiError = null;
  searchCredits = undefined;
  searchCalls = 0;
  aiCalls = 0;
  searchFailureAt = 0;
  searchResponse = undefined;
});
afterEach(() => {
  savedEnv.forEach(([name, value]) => { if (value === undefined) delete process.env[name]; else process.env[name] = value; });
});

function fakeClient(social = false, { policyFailAt = 0, saveFails = false } = {}) {
  const writes = [];
  const rpcCalls = [];
  let policyReads = 0;
  let lifecycle = "running"; // C1: models the existing finish contract for lifecycle read-back.
  const tenantBusiness = { id: "00000000-0000-4000-8000-000000000001", organization_id: "00000000-0000-4000-8000-000000000010", name: "IAM.ng", sector: "SaaS" };
  const client = {
    rpc(name, payload) {
      rpcCalls.push({ name, payload });
      if (name === "p4_finish_execution" && lifecycle === "running") lifecycle = payload.p_status;
      if (name === "p2_save_opportunities")
        return Promise.resolve({
          data: saveFails ? null : { inserted: 1, updated: 0 },
          error: saveFails ? { message: "Synthetic save failure" } : null,
        });
      const data = name === "p4_start_execution" ? { id: "00000000-0000-4000-8000-0000000000e1", replay: false, status: "running" }
        : name === "p2_reserve_agent" ? { allowed: true, token: "00000000-0000-4000-8000-000000000002", nextAllowedAt: "2026-12-03T13:00:00Z", lastStartedAt: "2026-12-03T12:45:00Z", serverNow: "2026-12-03T12:45:00Z" }
        : null;
      return Promise.resolve({ data, error: null });
    },
    from(table) {
      const result = { data: table === "agent_executions" ? { status: lifecycle } : table === "org_businesses" ? tenantBusiness : table === "org_monitor_keywords" && social ? [{ keyword: "IAM.ng", kind: "brand" }] : [], error: null };
      if (table === "org_agent_settings" && ++policyReads === policyFailAt)
        result.error = { message: "Synthetic policy failure" };
      const query = { then(resolve) { return Promise.resolve(result).then(resolve); } };
      ["select", "eq", "or", "is", "in", "not", "gte", "order", "limit", "maybeSingle", "single"].forEach(method => query[method] = () => query);
      ["insert", "update", "delete"].forEach(method => query[method] = payload => { writes.push({ table, method, payload }); return query; });
      return query;
    },
  };
  return { client, writes, rpcCalls };
}

describe("shared AI structured-output contract", () => {
  test("accepts valid plain JSON", () => {
    const value = normalizeStructuredOutput('{"opportunities":[{"title":"One","source_url":"https://example.org","score":50}]}', schema);
    expect(value.opportunities[0].title).toBe("One");
  });

  test("accepts JSON enclosed in markdown fences", () => {
    const value = normalizeStructuredOutput('```json\n{"opportunities":[{"title":"One","source_url":"https://example.org","score":50}]}\n```', schema);
    expect(value.opportunities).toHaveLength(1);
  });

  test("accepts JSON surrounded by explanatory text", () => {
    const value = normalizeStructuredOutput('Here is the result:\n{"opportunities":[{"title":"One","source_url":"https://example.org","score":50}]}\nI hope this helps.', schema);
    expect(value.opportunities[0].score).toBe(50);
  });

  test("narrowly repairs trailing commas without changing record content", () => {
    const value = normalizeStructuredOutput('{"opportunities":[{"title":"One","source_url":"https://example.org","score":50,},],}', schema);
    expect(value.opportunities[0].title).toBe("One");
  });

  test("missing required fields fail schema validation", () => {
    expect(() => normalizeStructuredOutput('{"opportunities":[{"title":"Missing URL","score":50}]}', schema)).toThrow(StructuredOutputError);
    try { normalizeStructuredOutput('{"opportunities":[{"title":"Missing URL","score":50}]}', schema); }
    catch (error) { expect(error.code).toBe("SCHEMA_MISMATCH"); }
  });

  test("invalid JSON and empty responses fail safely", () => {
    for (const raw of ["not JSON", "{broken", "", "   "]) {
      expect(() => normalizeStructuredOutput(raw, schema)).toThrow(StructuredOutputError);
    }
    try { normalizeStructuredOutput("", schema); } catch (error) { expect(error.code).toBe("EMPTY_RESPONSE"); }
    try { normalizeStructuredOutput("{broken", schema); } catch (error) { expect(error.code).toBe("INVALID_JSON"); }
  });

  test("unexpected response structures fail schema validation", () => {
    for (const raw of ['{"items":[]}', '"text"', '42', '[]']) {
      expect(() => normalizeStructuredOutput(raw, schema)).toThrow(StructuredOutputError);
    }
  });
});

describe("Stage 3.1 post-provider usage preservation and instrumentation", () => {
  const tenant = {
    organizationId: "00000000-0000-4000-8000-000000000010",
    businessId: "00000000-0000-4000-8000-000000000001",
  };

  function expectMeasuredFailure(result, rpcCalls, message) {
    expect(result.success).toBe(false);
    expect(result.error.code).toBe("DATA_FAILED");
    expect(result.error.message).toBe(message);
    expect(result.usage.ai).toMatchObject({
      calls: 1,
      input_tokens: 123,
      output_tokens: 45,
      cost_credits: null,
      cost_status: "unknown",
    });
    expect(result.usage.search).toMatchObject({
      attempts: 3,
      requests: 3,
      credits: 0.75,
      cost_status: "provider_reported",
    });
    expect(result.usage.search.results).toBe(3);
    expect(aiCalls).toBe(1);
    expect(searchCalls).toBe(3);
    expect(result.diagnostics.usagePersistence.status).toBe("persisted");
    expect(rpcCalls.find((c) => c.name === "p4_finish_execution").payload).toMatchObject({
      p_status: "failed",
      p_error: "DATA_FAILED",
    });
    expect(
      rpcCalls.find((c) => c.name === "p4_record_execution_usage").payload.p_usage.ai.input_tokens,
    ).toBe(123);
  }

  test("A1 policy reread failure preserves measured provider usage and failed outcome", async () => {
    searchCredits = 0.25;
    const { client, rpcCalls } = fakeClient(false, { policyFailAt: 4 });
    const result = await runScoutForUser(client, "synthetic-user", tenant);
    expectMeasuredFailure(
      result,
      rpcCalls,
      "Agent settings could not be read. No new results were saved.",
    );
    expect(rpcCalls.some((c) => c.name === "p2_save_opportunities")).toBe(false);
  });

  test("A2 opportunity save failure preserves measured provider usage and failed outcome", async () => {
    searchCredits = 0.25;
    const { client, rpcCalls } = fakeClient(false, { saveFails: true });
    const result = await runScoutForUser(client, "synthetic-user", tenant);
    expectMeasuredFailure(result, rpcCalls, "Opportunities could not be saved. Please retry.");
    expect(rpcCalls.filter((c) => c.name === "p2_save_opportunities")).toHaveLength(1);
  });

  test("A3 policy failure before provider work fabricates no usage", async () => {
    const { client, rpcCalls } = fakeClient(false, { policyFailAt: 1 });
    const result = await runScoutForUser(client, "synthetic-user", tenant);
    expect(result.success).toBe(false);
    expect(result.usage).toBeUndefined();
    expect(aiCalls).toBe(0);
    expect(searchCalls).toBe(0);
    expect(rpcCalls).toHaveLength(0);
  });

  test("D2 search timeout counts one initiated attempt and no successful response", async () => {
    searchFailureAt = 1;
    const result = await runScout(business);
    expect(result.success).toBe(false);
    expect(result.error.code).toBe("SEARCH_FAILED");
    expect(result.usage.search).toMatchObject({
      attempts: 1,
      requests: 0,
      results: 0,
      credits: null,
    });
    expect(searchCalls).toBe(1);
    expect(aiCalls).toBe(0);
  });

  test("D3 partial search failure retains one success across two real attempts", async () => {
    searchFailureAt = 2;
    searchCredits = 0.25;
    const result = await runScout(business);
    expect(result.success).toBe(false);
    expect(result.usage.search).toMatchObject({
      attempts: 2,
      requests: 1,
      results: 1,
      credits: 0.25,
    });
    expect(searchCalls).toBe(2);
    expect(aiCalls).toBe(0);
  });

  test("unsuccessful and malformed search responses never count as successful", async () => {
    for (const response of [{ success: false, web: [] }, {}, { web: "invalid" }, { web: [null] }]) {
      searchResponse = response;
      const result = await runScout(business);
      expect(result.success).toBe(false);
      expect(result.usage.search).toMatchObject({ attempts: 1, requests: 0, results: 0 });
    }
  });

  test("Nova also counts failed attempts without producing mentions or replies", async () => {
    searchFailureAt = 1;
    const { client, writes, rpcCalls } = fakeClient(true);
    const result = await runSocialSweepForUser(client, "synthetic-user", tenant);
    expect(result.success).toBe(false);
    expect(result.usage.search).toMatchObject({ attempts: 1, requests: 0, results: 0 });
    expect(writes).toHaveLength(0);
    expect(aiCalls).toBe(0);
    expect(rpcCalls.some((c) => c.name === "p4_enqueue_integration")).toBe(false);
  });
});

describe("Rhea response normalisation and provider usage", () => {
  test("the captured bare-array response is wrapped and categorised, then source-validated", async () => {
    const { category, ...legacyItem } = validItem;
    aiText = `Here are the findings:\n${JSON.stringify([legacyItem])}`;
    const result = await runScout(business);
    expect(result.success).toBe(true);
    expect(result.data.opportunities).toHaveLength(1);
    expect(result.data.opportunities[0].category).toBe("market_signal");
    expect(result.usage.ai.input_tokens).toBe(123);
    expect(result.usage.ai.output_tokens).toBe(45);
  });

  test("malformed responses create no opportunity records", async () => {
    aiText = "I could not produce JSON";
    const { client, writes, rpcCalls } = fakeClient();
    const result = await runScoutForUser(client, "user-test", { organizationId: "00000000-0000-4000-8000-000000000010", businessId: "00000000-0000-4000-8000-000000000001" });
    expect(result.success).toBe(false);
    expect(result.error.code).toBe("AI_OUTPUT_INVALID");
    expect(result.error.message).toContain("INVALID_JSON");
    expect(writes.filter(write => write.table === "org_opportunities")).toHaveLength(0);
    expect(rpcCalls.some(call => call.name === "p4_start_execution")).toBe(true);
    const usageCall = rpcCalls.find(call => call.name === "p4_record_execution_usage");
    expect(usageCall.payload.p_usage.ai.calls).toBe(1);
    expect(usageCall.payload.p_usage.search.requests).toBeGreaterThan(0);
  });

  test("malformed Nova responses create no mentions or misleading drafts", async () => {
    aiText = "Not a classification response";
    const { client, writes, rpcCalls } = fakeClient(true);
    const result = await runSocialSweepForUser(client, "user-test", { organizationId: "00000000-0000-4000-8000-000000000010", businessId: "00000000-0000-4000-8000-000000000001" });
    expect(result.success).toBe(false);
    expect(result.error.code).toBe("AI_OUTPUT_INVALID");
    expect(writes.filter(write => write.table === "org_mentions")).toHaveLength(0);
    expect(rpcCalls.some(call => call.name === "p4_start_execution")).toBe(true);
    const usageCall = rpcCalls.find(call => call.name === "p4_record_execution_usage");
    expect(usageCall.payload.p_usage.ai.calls).toBe(1);
    expect(usageCall.payload.p_usage.search.requests).toBe(3);
  });

  test("AI Gateway errors and timeouts return structured failures", async () => {
    for (const error of [Object.assign(new Error("gateway failed"), { statusCode: 500 }), Object.assign(new Error("timed out"), { statusCode: 504 }), new Error("network aborted")]) {
      aiError = error;
      const result = await runScout(business);
      expect(result.success).toBe(false);
      expect(result.error.code).toBe("AI_FAILED");
      expect(result.data).toBeUndefined();
    }
  });

  test("provider-reported search credits are summed per run", async () => {
    searchCredits = 0.25;
    const result = await runScout(business);
    expect(result.success).toBe(true);
    expect(result.usage.search.requests).toBeGreaterThan(0);
    expect(result.usage.search.credits).toBe(result.usage.search.requests * 0.25);
    expect(result.usage.search.cost_status).toBe("provider_reported");
  });

  test("search cost remains unknown when the provider exposes no usage", async () => {
    const result = await runScout(business);
    expect(result.success).toBe(true);
    expect(result.usage.search.requests).toBe(searchCalls);
    expect(result.usage.search.credits).toBeNull();
    expect(result.usage.search.cost_status).toBe("unknown");
    expect(result.usage.ai.cost_credits).toBeNull();
    expect(result.usage.ai.cost_status).toBe("unknown");
  });
});
