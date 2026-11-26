import type { SupabaseClient } from "@supabase/supabase-js";
import { setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { executionFailure, type ExecutionResult } from "./execution";
import type { AgentRole } from "./agents";

const timing = { nextAllowedAt: z.string(), lastStartedAt: z.string(), serverNow: z.string() };
const reservationSchema = z.union([
  z.object({ allowed: z.literal(true), token: z.string().uuid(), ...timing }),
  z.object({ allowed: z.literal(false), paused: z.literal(true) }),
  z.object({ allowed: z.literal(false), paused: z.literal(false), retryAfterSeconds: z.number().int().positive(), ...timing }),
]);
export async function controlledExecution<T>(client: SupabaseClient, userId: string, businessId: string, agent: AgentRole, work: () => Promise<ExecutionResult<T>>): Promise<ExecutionResult<T>> {
  const { data, error } = await client.rpc("p2_reserve_agent", { p_user: userId, p_business: businessId, p_agent: agent });
  if (error) return executionFailure("DATA_FAILED", "Execution limits could not be checked. No work was started.");
  const parsed = reservationSchema.safeParse(data);
  if (!parsed.success) return executionFailure("DATA_FAILED", "Execution timing could not be read. No work was started.");
  const slot = parsed.data;
  if (!slot.allowed) {
    if (slot.paused) return { success: true, status: "paused", data: null };
    return { success: false, error: { code: "RATE_LIMITED", message: "This agent is cooling down. Try again when the countdown ends.", retryAfterSeconds: slot.retryAfterSeconds, nextAllowedAt: slot.nextAllowedAt, lastStartedAt: slot.lastStartedAt, serverNow: slot.serverNow } };
  }
  let result: ExecutionResult<T>;
  try { result = await work(); }
  catch { result = executionFailure("DATA_FAILED", "Execution failed. The cooldown still applies; please retry later."); }
  const { error: logError } = await client.rpc("p2_finish_agent", { p_user: userId, p_business: businessId, p_agent: agent, p_token: slot.token, p_outcome: result.success ? result.status : "failed" });
  if (logError) console.error("Execution outcome logging failed.");
  if (result.success && result.status !== "paused") return { ...result, execution: { nextAllowedAt: slot.nextAllowedAt, lastStartedAt: slot.lastStartedAt, serverNow: slot.serverNow } };
  return result;
}
export function executionHttpResponse<T>(result: ExecutionResult<T>): ExecutionResult<T> {
  if (!result.success && result.error.code === "RATE_LIMITED") {
    setResponseStatus(429);
    if (result.error.retryAfterSeconds) setResponseHeader("Retry-After", String(result.error.retryAfterSeconds));
  }
  return result;
}