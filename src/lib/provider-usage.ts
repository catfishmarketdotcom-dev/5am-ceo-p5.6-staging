export type CostStatus = "provider_reported" | "estimated" | "unknown";

export type ProviderUsage = {
  ai: {
    calls: number;
    input_tokens: number | null;
    output_tokens: number | null;
    cost_credits: number | null;
    cost_status: CostStatus;
  };
  search: {
    /** In-memory diagnostics only; 0018 accepts the legacy fields below. */
    attempts?: number;
    requests: number;
    results: number;
    credits: number | null;
    cost_status: CostStatus;
  };
};

export function createProviderUsage(): ProviderUsage {
  return {
    ai: { calls: 0, input_tokens: null, output_tokens: null, cost_credits: null, cost_status: "unknown" },
    search: { attempts: 0, requests: 0, results: 0, credits: null, cost_status: "unknown" },
  };
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Count once immediately before each actual client request, including failed requests. */
export function recordSearchAttempt(usage: ProviderUsage): void {
  usage.search.attempts = (usage.search.attempts ?? 0) + 1;
}

/** Only valid successful responses count; requests retains its legacy success metric. */
export function recordSearchResponse(usage: ProviderUsage, response: unknown, resultCount: number): void {
  usage.search.requests++;
  usage.search.results += Math.max(0, resultCount);
  const reported = nonNegativeNumber((response as { creditsUsed?: unknown } | null)?.creditsUsed);
  if (reported !== null) {
    usage.search.credits = (usage.search.credits ?? 0) + reported;
    usage.search.cost_status = "provider_reported";
  }
}

/** Reject failed/malformed envelopes instead of counting them as empty successful searches. */
export function searchResponseItems(
  response: unknown,
): Array<{ url?: string; title?: string; description?: string }> {
  if (
    !response ||
    typeof response !== "object" ||
    ("success" in response && response.success === false)
  ) {
    throw new Error("Search response was unsuccessful.");
  }
  const items = "web" in response ? response.web : "data" in response ? response.data : null;
  if (
    !Array.isArray(items) ||
    items.some(
      (item) =>
        !item ||
        typeof item !== "object" ||
        ["url", "title", "description"].some((key) => key in item && typeof item[key] !== "string"),
    )
  ) {
    throw new Error("Search response did not match its contract.");
  }
  return items;
}

/** Explicitly project the installed 0018 allowlist; diagnostics must not break usage writes. */
export function persistedProviderUsage(usage: ProviderUsage): ProviderUsage {
  const { requests, results, credits, cost_status } = usage.search;
  const ai = usage.ai as Record<string, unknown>;
  const calls = nonNegativeNumber(ai["calls"]);
  // Allowlisted keys only; malformed values become null (unknown), never an invented measurement.
  const projected = {
    ...(calls === null ? {} : { calls }),
    input_tokens: nonNegativeNumber(ai["input_tokens"]),
    output_tokens: nonNegativeNumber(ai["output_tokens"]),
    cost_credits: nonNegativeNumber(ai["cost_credits"]),
    cost_status: costStatus(ai["cost_status"]),
  } as ProviderUsage["ai"];
  return { ai: projected, search: { requests, results, credits, cost_status } };
}

function costStatus(value: unknown): CostStatus {
  return value === "provider_reported" || value === "estimated" ? value : "unknown";
}

/** Token counts are measured; monetary cost remains unknown unless explicitly supplied. */
export function recordAiResponse(usage: ProviderUsage, result: { totalUsage?: { inputTokens?: number | undefined; outputTokens?: number | undefined } | undefined }): void {
  const input = nonNegativeNumber(result.totalUsage?.inputTokens);
  const output = nonNegativeNumber(result.totalUsage?.outputTokens);
  usage.ai.input_tokens = input === null ? usage.ai.input_tokens : (usage.ai.input_tokens ?? 0) + input;
  usage.ai.output_tokens = output === null ? usage.ai.output_tokens : (usage.ai.output_tokens ?? 0) + output;
}
