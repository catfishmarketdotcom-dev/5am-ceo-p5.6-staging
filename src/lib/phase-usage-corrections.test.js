import { test, expect, spyOn } from "bun:test";
import { z } from "zod";
import { orchestrate, recordExecutionUsage } from "./orchestrator.server";
import {
  createProviderUsage,
  recordSearchAttempt,
  recordSearchResponse,
  recordAiResponse,
  persistedProviderUsage,
} from "./provider-usage";
import { executionFailure } from "./execution";

const ctx = { organizationId: "synthetic-org", businessId: "synthetic-business", trigger: "user" };
function fakeClient({ failUsage = false, throwUsage = false } = {}) {
  const calls = [];
  // C1: models the existing p4_finish_execution contract (running rows only) for lifecycle read-back.
  let lifecycle = "running";
  return {
    calls,
    client: {
      from(table) {
        if (table !== "agent_executions") throw new Error(`unexpected table ${table}`);
        const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve({ data: { status: lifecycle }, error: null }) };
        return query;
      },
      async rpc(name, payload) {
        calls.push({ name, payload });
        if (name === "p4_finish_execution" && lifecycle === "running") lifecycle = payload.p_status;
        if (name === "p4_start_execution")
          return { data: { id: "synthetic-run", replay: false, status: "running" }, error: null };
        if (name === "p4_record_execution_usage") {
          if (throwUsage) throw new Error("sensitive-provider-payload");
          return {
            data: null,
            error: failUsage ? { message: "sensitive-provider-payload" } : null,
          };
        }
        return { data: null, error: null };
      },
    },
  };
}
function measuredUsage() {
  const usage = createProviderUsage();
  usage.ai.calls = 1;
  recordAiResponse(usage, { totalUsage: { inputTokens: 12, outputTokens: 7 } });
  recordSearchAttempt(usage);
  recordSearchResponse(usage, { creditsUsed: 0.5 }, 2);
  return usage;
}

test("B invalid structured output fails without discarding usage or retrying provider work", async () => {
  const { client, calls } = fakeClient();
  let providerCalls = 0;
  const usage = measuredUsage();
  const run = await orchestrate(
    client,
    ctx,
    "rhea",
    "Synthetic validation",
    async () => {
      providerCalls++;
      return { success: true, status: "success", data: { value: 42 }, usage };
    },
    { schema: z.object({ value: z.string() }) },
  );
  expect(run.status).toBe("failed");
  expect(run.result.success).toBe(false);
  expect(run.result.error).toEqual({
    code: "DATA_FAILED",
    message: "Agent output did not match its contract and was discarded.",
  });
  expect(run.result.usage).toEqual(usage);
  expect(providerCalls).toBe(1);
  expect(calls.find((c) => c.name === "p4_finish_execution").payload.p_status).toBe("failed");
  expect(calls.find((c) => c.name === "p4_record_execution_usage").payload.p_usage).toEqual(
    persistedProviderUsage(usage),
  );
});

test("C1 successful usage persistence is reported separately from successful execution", async () => {
  const { client } = fakeClient();
  const run = await orchestrate(client, ctx, "rhea", "Synthetic success", async () => ({
    success: true,
    status: "success",
    data: {},
    usage: measuredUsage(),
  }));
  expect(run.status).toBe("success");
  expect(run.usagePersistence).toEqual({ status: "persisted" });
  expect(run.result.diagnostics.usagePersistence).toEqual({ status: "persisted" });
});

test("C2 failed usage persistence is observable without changing successful execution", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    const { client, calls } = fakeClient({ failUsage: true });
    const run = await orchestrate(client, ctx, "rhea", "Synthetic success", async () => ({
      success: true,
      status: "success",
      data: {},
      usage: measuredUsage(),
    }));
    expect(run.status).toBe("success");
    expect(run.result.success).toBe(true);
    expect(run.result.diagnostics.usagePersistence).toEqual({
      status: "failed",
      code: "USAGE_PERSISTENCE_FAILED",
    });
    expect(calls.find((c) => c.name === "p4_finish_execution").payload.p_status).toBe("success");
    expect(log.mock.calls[0][0]).toMatchObject({
      event: "agent.usage.persistence",
      executionId: "synthetic-run",
      status: "failed",
      searchAttempts: 1,
      successfulSearchResponses: 1,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("sensitive-provider-payload");
  } finally {
    log.mockRestore();
  }
});

test("C3 business failure is preserved when usage persistence also fails", async () => {
  const { client, calls } = fakeClient({ failUsage: true });
  const run = await orchestrate(client, ctx, "rhea", "Synthetic failure", async () =>
    executionFailure("AI_OUTPUT_INVALID", "Original validation error", measuredUsage()),
  );
  expect(run.status).toBe("failed");
  expect(run.result.error).toEqual({
    code: "AI_OUTPUT_INVALID",
    message: "Original validation error",
  });
  expect(run.usagePersistence.status).toBe("failed");
  expect(calls.find((c) => c.name === "p4_finish_execution").payload.p_error).toBe(
    "AI_OUTPUT_INVALID",
  );
});

test("thrown usage transport failure returns safe diagnostics without masking outcome", async () => {
  const { client } = fakeClient({ throwUsage: true });
  expect(await recordExecutionUsage(client, "synthetic-run", measuredUsage())).toEqual({
    status: "failed",
    code: "USAGE_PERSISTENCE_FAILED",
  });
});

test("no provider usage means no attempted usage write", async () => {
  const { client, calls } = fakeClient();
  const run = await orchestrate(client, ctx, "rhea", "Synthetic failure", async () =>
    executionFailure("MISSING_CONFIG", "Before provider work"),
  );
  expect(run.usagePersistence).toEqual({ status: "not_attempted" });
  expect(calls.some((c) => c.name === "p4_record_execution_usage")).toBe(false);
});

test("D1 one successful request has one attempt and one successful response", () => {
  const usage = createProviderUsage();
  recordSearchAttempt(usage);
  recordSearchResponse(usage, {}, 0);
  expect(usage.search).toEqual({
    attempts: 1,
    requests: 1,
    results: 0,
    credits: null,
    cost_status: "unknown",
  });
});

test("D4 no request initiated means zero attempts and zero responses", () => {
  expect(createProviderUsage().search).toMatchObject({
    attempts: 0,
    requests: 0,
    results: 0,
    credits: null,
  });
});

test("D5 per-execution aggregation counts retries once and preserves unrelated metrics", () => {
  const usage = measuredUsage();
  recordSearchAttempt(usage); // Failed attempt, no response to account.
  recordSearchAttempt(usage); // Actual retry succeeds.
  recordSearchResponse(usage, { creditsUsed: 0.25 }, 3);
  expect(usage.search).toEqual({
    attempts: 3,
    requests: 2,
    results: 5,
    credits: 0.75,
    cost_status: "provider_reported",
  });
  expect(usage.ai).toMatchObject({
    calls: 1,
    input_tokens: 12,
    output_tokens: 7,
    cost_credits: null,
  });
  const persisted = persistedProviderUsage(usage);
  expect(Object.keys(persisted.search).sort()).toEqual([
    "cost_status",
    "credits",
    "requests",
    "results",
  ]);
  expect(persisted.search.requests).toBe(2);
  expect(usage.search.attempts).toBe(3);
});
