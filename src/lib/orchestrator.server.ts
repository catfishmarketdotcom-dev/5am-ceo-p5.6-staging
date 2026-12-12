import type { SupabaseClient } from "@supabase/supabase-js";
import type { ZodTypeAny } from "zod";
import type { AgentKey, ExecutionStatus, Trigger } from "./agent-registry";
import { statusForResult } from "./agent-registry";
import { executionFailure, type ExecutionResult, type LifecyclePersistence, type UsagePersistence } from "./execution";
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

/** Reads the stored lifecycle status; null when it cannot be read (callers fail closed). */
async function storedExecutionStatus(supabase: SupabaseClient, id: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.from("agent_executions").select("status").eq("id", id).maybeSingle();
    const status = (data as { status?: unknown } | null)?.status;
    return error || typeof status !== "string" ? null : status;
  } catch {
    return null;
  }
}

/** Late results may be committed only while the stored run is still running; anything else fails closed. */
export async function executionStillRunning(supabase: SupabaseClient, id: string): Promise<boolean> {
  return (await storedExecutionStatus(supabase, id)) === "running";
}

/**
 * The finish RPC returns void and silently keeps non-running rows, so the stored status is read back.
 * Never throws: callers must not mistake a lifecycle write failure for work that was never started.
 */
export async function finishExecution(supabase: SupabaseClient, id: string, status: ExecutionStatus, output: string | null, errorCode: string | null, cost = 0, briefId?: string): Promise<LifecyclePersistence> {
  let rpcFailed = false;
  try {
    const { error } = await supabase.rpc("p4_finish_execution", { p_id: id, p_status: status, p_output: output, p_error: errorCode, p_cost: cost, p_brief: briefId ?? null });
    rpcFailed = Boolean(error);
  } catch {
    rpcFailed = true;
  }
  const stored = await storedExecutionStatus(supabase, id);
  const lifecycle: LifecyclePersistence = stored === status ? { status: "confirmed" }
    : stored !== null && stored !== "running" ? { status: "superseded", stored }
    : rpcFailed ? { status: "failed", code: "FINISH_PERSISTENCE_FAILED" }
    : { status: "unconfirmed", code: "FINISH_UNCONFIRMED" };
  if (lifecycle.status !== "confirmed") console.error({ event: "agent.lifecycle.persistence", executionId: id, ...lifecycle });
  return lifecycle;
}

/** Caller-visible status: only a confirmed write reports the intended status. */
function reportedStatus(intended: ExecutionStatus, lifecycle: LifecyclePersistence): ExecutionStatus {
  if (lifecycle.status === "confirmed") return intended;
  return lifecycle.status === "superseded" ? (lifecycle.stored as ExecutionStatus) : "unknown";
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
  lifecycle?: LifecyclePersistence;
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
  const lifecycle = await finishExecution(supabase, started.id, status, summary, error, cost);
  const businessDataSaved = result.diagnostics?.businessDataSaved;
  const diagnostics = { ...result.diagnostics, usagePersistence, lifecycle };
  if (lifecycle.status !== "confirmed" && result.success && result.status !== "paused") {
    // Business records stay saved (no rollback, no replay), but success is never reported without a confirmed lifecycle.
    const message = lifecycle.status === "superseded" && lifecycle.stored === "unknown"
      ? "This run was already marked as having an unknown outcome. Its result was not confirmed; manual review is required and it will not be retried automatically."
      : businessDataSaved
        ? "Results were saved, but the run outcome could not be confirmed. Do not retry; manual review is required."
        : "The run outcome could not be confirmed. Do not retry; manual review is required.";
    result = { ...executionFailure("DATA_FAILED", message, result.usage), diagnostics };
  } else {
    result = { ...result, diagnostics };
  }
  return { executionId: started.id, status: reportedStatus(status, lifecycle), result, usagePersistence, lifecycle };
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
