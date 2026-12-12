import { z } from "zod";
import type { AgentRole } from "./agents";
import type { ExecutionResult } from "./execution";

/** Mirrors public.agent_registry. Runtime truth is the database row; this copy drives types and UI labels. */
export const agentKeys = ["avery", "rhea", "nova", "iris", "marcus", "juno", "elena", "theo"] as const;
export type AgentKey = (typeof agentKeys)[number];
export type RuntimeType = "native" | "unavailable";
export type Trigger = "user" | "schedule" | "agent" | "retry";

export type RegistryEntry = { agent_key: AgentKey; role_id: AgentRole; runtime_type: RuntimeType; supported_triggers: Trigger[]; required_permissions: string[]; version: number };
export const agentRegistry: Record<AgentKey, RegistryEntry> = {
  avery: { agent_key: "avery", role_id: "ceo", runtime_type: "native", supported_triggers: ["user", "schedule"], required_permissions: ["operate", "create_tasks", "delegate"], version: 1 },
  rhea: { agent_key: "rhea", role_id: "scout", runtime_type: "native", supported_triggers: ["user", "schedule", "agent"], required_permissions: ["operate"], version: 1 },
  nova: { agent_key: "nova", role_id: "social", runtime_type: "native", supported_triggers: ["user", "schedule", "agent"], required_permissions: ["operate"], version: 1 },
  iris: { agent_key: "iris", role_id: "research", runtime_type: "unavailable", supported_triggers: ["agent"], required_permissions: ["operate"], version: 1 },
  marcus: { agent_key: "marcus", role_id: "sales", runtime_type: "unavailable", supported_triggers: ["agent"], required_permissions: ["operate"], version: 1 },
  juno: { agent_key: "juno", role_id: "content", runtime_type: "unavailable", supported_triggers: ["agent"], required_permissions: ["operate"], version: 1 },
  elena: { agent_key: "elena", role_id: "finance", runtime_type: "unavailable", supported_triggers: ["agent"], required_permissions: ["operate"], version: 1 },
  theo: { agent_key: "theo", role_id: "operations", runtime_type: "unavailable", supported_triggers: ["agent"], required_permissions: ["operate"], version: 1 },
};
export function keyForRole(role: AgentRole): AgentKey {
  const hit = agentKeys.find(k => agentRegistry[k].role_id === role);
  if (!hit) throw new Error(`Unregistered agent role: ${role}`);
  return hit;
}

export const MAX_DELEGATION_DEPTH = 3;
/** Same rule the database enforces: no self/ancestor targets and bounded depth. */
export function delegationAllowed(chain: readonly string[], from: string, to: string, depth: number): boolean {
  return to !== from && !chain.includes(to) && depth < MAX_DELEGATION_DEPTH;
}

export const executionStatuses = ["running", "success", "no_results", "paused", "unavailable", "rate_limited", "failed", "rejected", "abandoned", "unknown"] as const;
export type ExecutionStatus = (typeof executionStatuses)[number];
export const executionStatusLabels: Record<ExecutionStatus, string> = {
  running: "Running", success: "Ran", no_results: "Ran — nothing new", paused: "Paused", unavailable: "Not yet available",
  rate_limited: "Cooling down", failed: "Failed", rejected: "Rejected", abandoned: "Abandoned", unknown: "Outcome unknown — review",
};
/** Ambiguous outcomes must never be retried automatically. */
export function retryAllowed(status: ExecutionStatus): boolean {
  return status === "failed" || status === "rate_limited" || status === "abandoned";
}

export function statusForResult(result: ExecutionResult<unknown>): { status: ExecutionStatus; error: string | null } {
  if (result.success) return { status: result.status, error: null };
  return { status: result.error.code === "RATE_LIMITED" ? "rate_limited" : "failed", error: result.error.code };
}

/** Structured output contracts per native runtime; validated before persistence. */
export const outputSchemas = {
  rhea: z.object({ opportunities: z.array(z.object({ title: z.string().min(1), summary: z.string(), source_url: z.string().url(), score: z.number().min(0).max(100), category: z.string() })) }).passthrough(),
  nova: z.object({ mentions: z.array(z.object({ platform: z.string(), snippet: z.string() }).passthrough()) }),
  avery: z.object({ briefId: z.string().uuid() }),
} as const;
