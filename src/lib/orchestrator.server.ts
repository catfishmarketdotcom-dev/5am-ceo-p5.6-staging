import type { SupabaseClient } from "@supabase/supabase-js";
import type { ZodTypeAny } from "zod";
import type { AgentKey, ExecutionStatus, Trigger } from "./agent-registry";
import { statusForResult } from "./agent-registry";
import { executionFailure, type ExecutionResult, type UsagePersistence } from "./execution";
import { persistedProviderUsage } from "./provider-usage";

export type ExecutionContext = { organizationId: string; businessId: string; trigger: Trigger; parentExecutionId?: string; retryOf?: string; idempotencyKey?: string };
type Started = { id: string; replay: boolean; status: ExecutionStatus; error_code?: string | null };

/** Marks this business's runs with no outcome after the lease window as unknown (never retried). */
export async function reconcileStaleExecutions(supabase: SupabaseClient, ctx: Pick<ExecutionContext, "organizationId" | "businessId">) {
  const { error } = await supabase.rpc("p4_reconcile_stale_executions", { p_org: ctx.organizationId, p_business: ctx.businessId, p_minutes: 30 });
  if (error) console.error("Stale agent runs could not be reconciled.");
}

export async function startExecution(supabase: SupabaseClient, ctx: ExecutionContext, agent: AgentKey, input: string): Promise<Started> {
  await reconcileStaleExecutions(supabase, ctx);
  const { data, error } = await supabase.rpc("p4_start_execution", {
    p_org: ctx.organizationId, p_business: ctx.businessId, p_agent: agent, p_trigger: ctx.trigger,
    p_parent: ctx.parentExecutionId ?? null, p_retry_of: ctx.retryOf ?? null, p_idempotency_key: ctx.idempotencyKey ?? null, p_input: input,
  });
  const row = data as Started | null;
  if (error || !row?.id) throw new Error("The agent run could not be recorded. No work was started.");
  return row;
}

export async function finishExecution(supabase: SupabaseClient, id: string, status: ExecutionStatus, output: string | null, errorCode: string | null, cost = 0, briefId?: string) {
  const { error } = await supabase.rpc("p4_finish_execution", { p_id: id, p_status: status, p_output: output, p_error: errorCode, p_cost: cost, p_brief: briefId ?? null });
  if (error) console.error("Agent run outcome could not be recorded.");
}

/** Stores only the fixed, privacy-safe usage contract accepted by the database. */
export async function recordExecutionUsage(
  supabase: SupabaseClient,
  id: string,
  usage: NonNullable<ExecutionResult<unknown>["usage"]>,
): Promise<UsagePersistence> {
  let outcome: UsagePersistence;
  try {
    const { error } = await supabase.rpc("p4_record_execution_usage", {
      p_id: id,
      p_usage: persistedProviderUsage(usage),
    });
    outcome = error
      ? { status: "failed", code: "USAGE_PERSISTENCE_FAILED" }
      : { status: "persisted" };
  } catch {
    outcome = { status: "failed", code: "USAGE_PERSISTENCE_FAILED" };
  }
  // Fixed diagnostic fields only: never log provider errors, payloads or credentials.
  const diagnostic = {
    event: "agent.usage.persistence",
    executionId: id,
    ...outcome,
    searchAttempts: usage.search.attempts ?? null,
    successfulSearchResponses: usage.search.requests,
  };
  if (outcome.status === "failed") console.error(diagnostic);
  else console.info(diagnostic);
  return outcome;
}

export type Orchestrated<T> = {
  executionId: string;
  status: ExecutionStatus;
  result: ExecutionResult<T> | null;
  usagePersistence?: UsagePersistence;
};

/**
 * Native execution path for any registered agent. Scope, role, pause, loop and runtime-availability checks run in the
 * database before work; non-native or paused agents are recorded and never executed.
 */
export async function orchestrate<T>(supabase: SupabaseClient, ctx: ExecutionContext, agent: AgentKey, input: string, runtime: (executionId: string) => Promise<ExecutionResult<T>>,
  options: { paused?: boolean; schema?: ZodTypeAny; summarize?: (data: T) => string; estimateCost?: (data: T) => number } = {}): Promise<Orchestrated<T>> {
  const started = await startExecution(supabase, ctx, agent, input);
  if (started.replay || started.status !== "running") return { executionId: started.id, status: started.status, result: null };
  // App-level policy is checked too; a pause seen at either layer wins and no runtime work happens.
  if (options.paused) { await finishExecution(supabase, started.id, "paused", null, null); return { executionId: started.id, status: "paused", result: null }; }
  let result: ExecutionResult<T>;
  try {
    result = await runtime(started.id);
  } catch {
    result = executionFailure("DATA_FAILED", "Agent run failed.");
  }
  if (
    result.success &&
    result.status !== "paused" &&
    options.schema &&
    !options.schema.safeParse(result.data).success
  ) {
    result = executionFailure(
      "DATA_FAILED",
      "Agent output did not match its contract and was discarded.",
      result.usage,
    );
  }
  const { status, error } = statusForResult(result);
  const summary = result.success && result.status !== "paused" && options.summarize ? options.summarize(result.data) : result.success ? null : result.error.message;
  const cost = result.success && result.status !== "paused" && options.estimateCost ? options.estimateCost(result.data) : 0;
  const usagePersistence: UsagePersistence = result.usage
    ? await recordExecutionUsage(supabase, started.id, result.usage)
    : { status: "not_attempted" };
  result = { ...result, diagnostics: { ...result.diagnostics, usagePersistence } };
  await finishExecution(supabase, started.id, status, summary, error, cost);
  return { executionId: started.id, status, result, usagePersistence };
}

/** Explicit delegation; the database rejects paused receivers, loops and agents without delegate permission. */
export async function delegateTask(supabase: SupabaseClient, executionId: string, to: AgentKey, task: { title: string; detail?: string | null; priority?: number; existingTaskId?: string }) {
  const { data, error } = await supabase.rpc("p4_delegate_task", { p_execution: executionId, p_to_agent: to, p_title: task.title, p_detail: task.detail ?? null, p_priority: task.priority ?? 3, p_task: task.existingTaskId ?? null });
  if (error) return { ok: false as const, reason: error.message };
  return { ok: true as const, taskId: data as string | null };
}

export async function enqueueIntegration(supabase: SupabaseClient, executionId: string, type: "brief.ready" | "opportunities.saved" | "mentions.saved", payload: Record<string, unknown>) {
  const { error } = await supabase.rpc("p4_enqueue_integration", { p_execution: executionId, p_type: type, p_payload: payload });
  if (error) console.error("Integration event could not be queued.");
}

// Rough per-call token cost estimates (USD) for observability only; not billing.
export const COST = { aiCall: 0.002, searchCall: 0.001 };
