import { businessBrainContext, type BusinessBrain } from "./business-brain";
import { executionFailure, providerFailure, type ExecutionResult } from "./execution";
import { readAgentPolicy } from "./agent-policy.server";
import Firecrawl from "@mendable/firecrawl-js";
import { generateText } from "ai";
import { z } from "zod";
import { normalizeStructuredOutput, STRUCTURED_OUTPUT_RULES } from "./structured-output";
import {
  createProviderUsage,
  recordAiResponse,
  recordSearchAttempt,
  recordSearchResponse,
  searchResponseItems,
} from "./provider-usage";
import { executionStillRunning, orchestrate } from "./orchestrator.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { normalizeSourceUrl } from "./reliability";
import { saveOpportunities } from "./reliability.server";
import { controlledExecution } from "./execution-control.server";

export type ScoutFinding = {
  title: string;
  url: string;
  snippet: string;
};

export type ScoutOpportunity = {
  title: string;
  summary: string;
  source_url: string;
  score: number;
  category: "partnership" | "tender" | "market_signal" | "competitor" | "press";
};

const OpportunitySchema = z.object({
  opportunities: z
    .array(
      z.object({
        title: z.string().min(1),
        summary: z.string().min(1),
        source_url: z.string().min(1),
        score: z.number().min(0).max(100),
        category: z.enum([
          "partnership",
          "tender",
          "market_signal",
          "competitor",
          "press",
        ]),
      }),
    )
    .max(8),
});

/** Accept the captured legacy bare-array transport; every record is still schema-validated. */
function normalizeOpportunityTransport(value: unknown): unknown {
  const envelope = Array.isArray(value) ? { opportunities: value } : value;
  if (!envelope || typeof envelope !== "object" || !("opportunities" in envelope) || !Array.isArray(envelope.opportunities)) return envelope;
  return {
    ...envelope,
    opportunities: envelope.opportunities.map(item =>
      item && typeof item === "object" && !("category" in item) ? { ...item, category: "market_signal" } : item),
  };
}

function buildQueries(business: {
  sector?: string | null;
  goals?: string[] | null;
  channels?: string[] | null;
}): string[] {
  const sector = business.sector?.trim() || "small business";
  const goals = (business.goals ?? []).slice(0, 2);
  const queries = [
    `${sector} new partnerships announcement`,
    `${sector} request for proposal OR tender 2026`,
    `${sector} funding round OR acquisition`,
  ];
  for (const g of goals) {
    queries.push(`${sector} ${g}`);
  }
  return queries.slice(0, 4);
}

export async function runScout(
  business: {
    name?: string | null;
    sector?: string | null;
    goals?: string[] | null;
    channels?: string[] | null;
    constraints?: string | null;
  } | null,
): Promise<ExecutionResult<{ findings: ScoutFinding[]; opportunities: ScoutOpportunity[] }>> {
  const firecrawlKey = process.env['FIRECRAWL_API_KEY'];
  const aiKey = process.env['LOVABLE_API_KEY'];
  if (!business?.name?.trim() || !business.sector?.trim()) return executionFailure("MISSING_CONFIG", "Add your business name and sector in Settings before running Scout.");
  if (!firecrawlKey || !aiKey) return executionFailure("MISSING_CONFIG", "Live search or AI is not configured. Ask the app owner to reconnect search and AI services.");

  const firecrawl = new Firecrawl({ apiKey: firecrawlKey });
  const queries = buildQueries(business);
  const usage = createProviderUsage();

  const findings: ScoutFinding[] = [];
  for (const q of queries) {
    try {
      recordSearchAttempt(usage);
      const res = await firecrawl.search(q, {
        limit: 4,
        tbs: "qdr:w",
      });
      const web = searchResponseItems(res);
      recordSearchResponse(usage, res, web.length);
      for (const r of web) {
        if (!r.url || !r.title) continue;
        const normalized = normalizeSourceUrl(r.url);
        if (!normalized) continue;
        findings.push({
          title: r.title,
          url: normalized,
          snippet: r.description ?? "",
        });
      }
    } catch (err) {
      return providerFailure(err, "SEARCH_FAILED", usage);
    }
  }

  // Deduplicate by URL
  const seen = new Set<string>();
  const unique = findings.filter((f) => {
    if (seen.has(f.url)) return false;
    seen.add(f.url);
    return true;
  });

  if (unique.length === 0) {
    return { success: true, status: "no_results", data: { findings: [], opportunities: [] }, usage };
  }

  // Use AI to qualify findings into scored opportunities tied to the business
  const gateway = createLovableAiGatewayProvider(aiKey);
  const businessContext = businessBrainContext({ ...(business as Partial<BusinessBrain>), name: business.name ?? "the company" });

  const findingsText = unique
    .slice(0, 16)
    .map((f, i) => `[${i + 1}] ${f.title}\n${f.url}\n${f.snippet}`)
    .join("\n\n");

  try {
    usage.ai.calls++;
    const response = await generateText({
      model: gateway("google/gemini-2.5-flash"),
      system:
        "You are Rhea, an Opportunity Scout. You scan real-world signals and qualify which are genuinely actionable for a specific founder. Be ruthless — discard noise. Score 0-100 by relevance × actionability × urgency.",
      prompt: `${businessContext}

Below are real signals pulled from the open web in the last 7 days. Pick the 3-6 most actionable for this founder. Each opportunity must reference the source URL it came from. Rewrite the title/summary to make the founder's next move obvious.

${STRUCTURED_OUTPUT_RULES}
Contract: {"opportunities":[{"title":"string","summary":"string","source_url":"one supplied URL","score":0,"category":"partnership | tender | market_signal | competitor | press"}]}
Every field is required. score is a number from 0 to 100. Return an empty opportunities array when nothing is actionable.

${findingsText}`,
    });
    recordAiResponse(usage, response);
    const output = normalizeStructuredOutput(response.text, OpportunitySchema, { prepare: normalizeOpportunityTransport });
    const allowedUrls = new Set(unique.map(f => f.url));
    const opportunities = output.opportunities.flatMap(o => {
      const url = normalizeSourceUrl(o.source_url);
      return url && allowedUrls.has(url) ? [{ ...o, source_url: url }] : [];
    });
    return { success: true, status: opportunities.length ? "success" : "no_results", data: { findings: unique, opportunities }, usage };
  } catch (err) {
    return providerFailure(err, "AI_FAILED", usage);
  }
}

/** Shared by standalone Scout and the brief; neither path can bypass reservation. */
export async function runScoutWithControl(
  supabase: SupabaseClient,
  userId: string,
  business: { id: string; organization_id: string; name?: string | null; sector?: string | null; goals?: string[] | null; channels?: string[] | null; constraints?: string | null },
  reuseDuringCooldown = false,
): ReturnType<typeof runScout> {
  try { if ((await readAgentPolicy(supabase, business.organization_id, business.id)).paused.has("scout")) return { success: true, status: "paused", data: null }; }
  catch { return executionFailure("DATA_FAILED", "Agent settings could not be read. No work was started."); }
  if (!business.name?.trim() || !business.sector?.trim() || !process.env['FIRECRAWL_API_KEY'] || !process.env['LOVABLE_API_KEY']) return runScout(business);
  const result = await controlledExecution(supabase, userId, business.id, "scout", () => runScout(business));
  if (reuseDuringCooldown && !result.success && result.error.code === "RATE_LIMITED" && result.error.retryAfterSeconds) {
    const { data, error } = await supabase.from("org_opportunities").select("title,summary,score,source_url,payload")
      .eq("organization_id", business.organization_id).eq("business_id", business.id).eq("source_agent", "scout").eq("identity_active", true)
      .gte("last_seen_at", new Date(Date.now() - 7 * 86400000).toISOString()).order("score", { ascending: false }).limit(8);
    if (error) return executionFailure("DATA_FAILED", "Saved Scout signals could not be read.");
    const opportunities: ScoutOpportunity[] = (data ?? []).flatMap(o => {
      const url = o.source_url ? normalizeSourceUrl(o.source_url) : null;
      if (!url) return [];
      return [{ title: o.title, summary: o.summary ?? "", score: Number(o.score), source_url: url, category: "market_signal" as const }];
    });
    return { success: true, status: opportunities.length ? "success" : "no_results", data: { findings: [], opportunities } };
  }
  return result;
}

async function runScoutForUserRuntime(
  supabase: SupabaseClient,
  userId: string,
  tenant: { organizationId: string; businessId: string },
  executionId: string,
): Promise<ExecutionResult<{ inserted: number; updated?: number }>> {
  let policy;
  try { policy = await readAgentPolicy(supabase, tenant.organizationId, tenant.businessId); }
  catch { return executionFailure("DATA_FAILED", "Agent settings could not be read. Please retry."); }
  if (policy.paused.has("scout")) return { success: true, status: "paused", data: null };
  const { data: business, error: businessError } = await supabase
    .from("org_businesses")
    .select("*")
    .eq("organization_id", tenant.organizationId).eq("id", tenant.businessId)
    .maybeSingle();

  if (businessError) return executionFailure("DATA_FAILED", "Business settings could not be read. Please retry.");
  if (!business?.id) return executionFailure("MISSING_CONFIG", "Add your business name and sector in Settings before running Scout.");
  const result = await runScoutWithControl(supabase, userId, business);
  if (!result.success || result.status === "paused") return result;
  const { opportunities } = result.data;
  if (opportunities.length === 0)
    return {
      success: true,
      status: "no_results",
      data: { inserted: 0 },
      ...(result.execution ? { execution: result.execution } : {}),
      ...(result.usage ? { usage: result.usage } : {}),
    };
  try {
    if (
      (await readAgentPolicy(supabase, tenant.organizationId, tenant.businessId)).paused.has(
        "scout",
      )
    )
      return {
        success: true,
        status: "paused",
        data: null,
        ...(result.usage ? { usage: result.usage } : {}),
      };
  } catch {
    return executionFailure(
      "DATA_FAILED",
      "Agent settings could not be read. No new results were saved.",
      result.usage,
    );
  }

  if (!business?.id)
    return executionFailure(
      "DATA_FAILED",
      "Business settings could not be read. Please retry.",
      result.usage,
    );
  // The stored lifecycle decides whether provider output may still be committed; late results are discarded.
  if (!(await executionStillRunning(supabase, executionId)))
    return {
      ...executionFailure(
        "DATA_FAILED",
        "This run was already marked as having an unknown outcome before results arrived. No new results were saved; manual review is required.",
        result.usage,
      ),
      diagnostics: { usagePersistence: { status: "not_attempted" }, businessDataSaved: false, lateResultDiscarded: true },
    };
  let saved;
  try {
    saved = await saveOpportunities(
      supabase,
      userId,
      business.id,
      opportunities.map((o) => ({ ...o, source_agent: "scout" })),
    );
  } catch {
    return executionFailure(
      "DATA_FAILED",
      "Opportunities could not be saved. Please retry.",
      result.usage,
    );
  }

  await supabase.rpc("p2_log_agent", { p_business: business.id, p_agent: "scout", p_action: "scout_swept", p_detail: `Saved ${saved.inserted} new findings and refreshed ${saved.updated} existing findings from live web signals.` });

  return { success: true, status: "success", data: saved, ...(result.execution ? { execution: result.execution } : {}), ...(result.usage ? { usage: result.usage } : {}), diagnostics: { usagePersistence: { status: "not_attempted" }, businessDataSaved: true } };
}

/** Standalone discovery uses the same native run history as brief-delegated discovery. */
export async function runScoutForUser(
  supabase: SupabaseClient,
  userId: string,
  tenant: { organizationId: string; businessId: string },
): Promise<ExecutionResult<{ inserted: number; updated?: number }>> {
  try {
    if ((await readAgentPolicy(supabase, tenant.organizationId, tenant.businessId)).paused.has("scout")) return { success: true, status: "paused", data: null };
  } catch {
    return executionFailure("DATA_FAILED", "Agent settings could not be read. Please retry.");
  }
  try {
    const run = await orchestrate(supabase, { ...tenant, trigger: "user" }, "rhea", "Standalone opportunity discovery",
      (executionId) => runScoutForUserRuntime(supabase, userId, tenant, executionId),
      { summarize: d => `Saved ${d.inserted} new findings and refreshed ${d.updated ?? 0} existing findings.` });
    return run.result ?? (run.status === "paused"
      ? { success: true, status: "paused", data: null }
      : executionFailure("DATA_FAILED", "The agent run did not start. No work was performed."));
  } catch {
    // Reached only when the run could not be started; later lifecycle failures are returned, not thrown.
    return executionFailure("DATA_FAILED", "The agent run could not be recorded. No work was started.");
  }
}
