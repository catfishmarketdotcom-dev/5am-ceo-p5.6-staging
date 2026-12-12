import { resolveAgent, type AgentRole } from "./agents";
import type { ProviderUsage } from "./provider-usage";
import { StructuredOutputError } from "./structured-output";

export type ExecutionCode = "MISSING_CONFIG" | "SEARCH_FAILED" | "AI_FAILED" | "AI_OUTPUT_INVALID" | "RATE_LIMITED" | "DATA_FAILED";
export type ExecutionTiming = { nextAllowedAt: string; lastStartedAt: string; serverNow: string };
export type UsagePersistence =
  | { status: "not_attempted" }
  | { status: "persisted" }
  | { status: "failed"; code: "USAGE_PERSISTENCE_FAILED" };
/** Lifecycle persistence is verified separately from business output; only "confirmed" proves the stored outcome. */
export type LifecyclePersistence =
  | { status: "confirmed" }
  | { status: "failed"; code: "FINISH_PERSISTENCE_FAILED" }
  | { status: "unconfirmed"; code: "FINISH_UNCONFIRMED" }
  | { status: "superseded"; stored: string };
export type ExecutionDiagnostics = {
  usagePersistence: UsagePersistence;
  lifecycle?: LifecyclePersistence;
  /** Set by runtimes that commit business records; true means records were saved before the outcome below. */
  businessDataSaved?: boolean;
  lateResultDiscarded?: boolean;
};
export type ExecutionResult<T> = (
  | { success: true; status: "success" | "no_results"; data: T; execution?: ExecutionTiming; usage?: ProviderUsage }
  | { success: true; status: "paused"; data: null; usage?: ProviderUsage }
  | {
      success: false;
      error: {
        code: ExecutionCode;
        message: string;
        retryAfterSeconds?: number;
        nextAllowedAt?: string;
        lastStartedAt?: string;
        serverNow?: string;
      };
      usage?: ProviderUsage;
    }
) & { diagnostics?: ExecutionDiagnostics };

export function executionFailure(code: ExecutionCode, message: string, usage?: ProviderUsage): ExecutionResult<never> {
  return { success: false, error: { code, message }, ...(usage ? { usage } : {}) };
}

export function providerFailure(error: unknown, stage: "SEARCH_FAILED" | "AI_FAILED", usage?: ProviderUsage) {
  if (error instanceof StructuredOutputError) {
    return executionFailure("AI_OUTPUT_INVALID", `AI response validation failed (${error.code}). No new results were saved. Please retry.`, usage);
  }
  const status = typeof error === "object" && error !== null
    ? ("statusCode" in error ? error.statusCode : "status" in error ? error.status : null)
    : null;
  return executionFailure(status === 429 ? "RATE_LIMITED" : stage,
    status === 429 ? "The service rate limit was reached. Please try again later."
      : stage === "SEARCH_FAILED" ? "Live search failed. Please retry; contact the app owner if it continues."
      : "AI analysis failed. No new results were saved. Please retry.", usage);
}

export type AgentSetting = { agent: string; enabled: boolean; custom_prompt?: string | null };
export function pausedAgentIds(settings: AgentSetting[]): Set<AgentRole> {
  return new Set(settings.filter(s => s.enabled === false).flatMap(s => {
    const agent = resolveAgent(s.agent);
    return agent ? [agent.id] : [];
  }));
}
export function activeAssignment(value: string, paused: Set<AgentRole>): AgentRole | null {
  const aliases: Record<string, AgentRole> = { scout: "scout", sales: "sales", research: "research", social: "social", content: "content", finance: "finance", operations: "operations", ceo: "ceo" };
  const role = resolveAgent(value)?.id ?? aliases[value.trim().toLowerCase()];
  return role && !paused.has(role) ? role : null;
}
export function requiresOnboarding(profile: { onboarded_at: string | null } | null): boolean {
  return !profile?.onboarded_at;
}
/** Business overrides win for prompts; a pause at either level keeps the agent paused. */
export function mergeAgentSettings(rows: Array<AgentSetting & { business_id: string | null }>): AgentSetting[] {
  const out = new Map<string, AgentSetting>();
  for (const r of [...rows].sort((a, b) => Number(a.business_id !== null) - Number(b.business_id !== null))) {
    const prev = out.get(r.agent);
    out.set(r.agent, { agent: r.agent, enabled: (prev?.enabled ?? true) && r.enabled, custom_prompt: r.business_id !== null && r.custom_prompt ? r.custom_prompt : r.custom_prompt ?? prev?.custom_prompt ?? null });
  }
  return [...out.values()];
}
