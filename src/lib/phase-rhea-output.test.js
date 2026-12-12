import { describe, test, expect, mock, beforeEach, afterEach } from "bun:test";
import { z } from "zod";

let aiText = "{}";
let aiError = null;
let searchCredits;
let searchCalls = 0;
mock.module("@mendable/firecrawl-js", () => ({ default: class {
  async search() {
    searchCalls++;
    return { web: [{ title: "Real signal", url: "https://example.org/signal", description: "A source" }], ...(searchCredits === undefined ? {} : { creditsUsed: searchCredits }) };
  }
} }));
mock.module("ai", () => ({
  generateText: async () => {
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
});
afterEach(() => {
  savedEnv.forEach(([name, value]) => { if (value === undefined) delete process.env[name]; else process.env[name] = value; });
});

function fakeClient(social = false) {
  const writes = [];
  const rpcCalls = [];
  const tenantBusiness = { id: "00000000-0000-4000-8000-000000000001", organization_id: "00000000-0000-4000-8000-000000000010", name: "IAM.ng", sector: "SaaS" };
  const client = {
    rpc(name, payload) {
      rpcCalls.push({ name, payload });
      const data = name === "p4_start_execution" ? { id: "00000000-0000-4000-8000-0000000000e1", replay: false, status: "running" }
        : name === "p2_reserve_agent" ? { allowed: true, token: "00000000-0000-4000-8000-000000000002", nextAllowedAt: "2026-12-03T13:00:00Z", lastStartedAt: "2026-12-03T12:45:00Z", serverNow: "2026-12-03T12:45:00Z" }
        : null;
      return Promise.resolve({ data, error: null });
    },
    from(table) {
      const result = { data: table === "org_businesses" ? tenantBusiness : table === "org_monitor_keywords" && social ? [{ keyword: "IAM.ng", kind: "brand" }] : [], error: null };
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
