import { businessBrainContext } from "./business-brain";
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
  type ProviderUsage,
} from "./provider-usage";
import { executionStillRunning, orchestrate } from "./orchestrator.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { controlledExecution } from "./execution-control.server";

export type RawMention = {
  platform: "reddit" | "x" | "web" | "news" | "forum";
  external_url: string;
  author: string | null;
  title: string | null;
  snippet: string;
  matched_keyword: string;
};

const ClassificationSchema = z.object({
  items: z
    .array(
      z.object({
        external_url: z.string(),
        sentiment: z.enum([
          "positive",
          "neutral",
          "negative",
          "angry",
          "excited",
          "confused",
        ]),
        intent: z.enum([
          "purchase",
          "question",
          "complaint",
          "praise",
          "recommendation_request",
          "comparison",
          "support",
          "spam",
          "other",
        ]),
        urgency: z.number().min(0).max(100),
        score: z.number().min(0).max(100),
        summary: z.string(),
        suggested_reply: z.string(),
      }),
    )
    .max(40),
});

function detectPlatform(url: string): RawMention["platform"] {
  if (/reddit\.com/i.test(url)) return "reddit";
  if (/(twitter|x)\.com/i.test(url)) return "x";
  if (/news\.google|bloomberg|reuters|techcrunch|forbes/i.test(url)) return "news";
  if (/forum|community|discourse|stackexchange/i.test(url)) return "forum";
  return "web";
}

function extractAuthor(url: string): string | null {
  const reddit = url.match(/reddit\.com\/user\/([^/?#]+)/i);
  if (reddit?.[1]) return `u/${reddit[1]}`;
  const twitter = url.match(/(?:twitter|x)\.com\/([^/?#]+)/i);
  if (twitter?.[1] && !["search", "home", "i"].includes(twitter[1])) return `@${twitter[1]}`;
  return null;
}

function buildQueries(keyword: string): string[] {
  const q = `"${keyword}"`;
  return [
    `site:reddit.com ${q}`,
    `site:twitter.com ${q} OR site:x.com ${q}`,
    `${q} review OR recommendation OR "looking for"`,
  ];
}

async function sweepKeyword(
  firecrawl: Firecrawl,
  keyword: string,
  usage: ProviderUsage,
): Promise<RawMention[]> {
  const found: RawMention[] = [];
  for (const q of buildQueries(keyword)) {
    recordSearchAttempt(usage);
    const res = await firecrawl.search(q, { limit: 5, tbs: "qdr:w" });
    const web = searchResponseItems(res);
    recordSearchResponse(usage, res, web.length);
    for (const r of web) {
      if (!r.url) continue;
      found.push({
        platform: detectPlatform(r.url),
        external_url: r.url,
        author: extractAuthor(r.url),
        title: r.title ?? null,
        snippet: r.description ?? r.title ?? "",
        matched_keyword: keyword,
      });
    }
  }
  return found;
}

async function runSocialSweepForUserRuntime(
  supabase: SupabaseClient,
  userId: string,
  tenant: { organizationId: string; businessId: string },
  executionId: string,
): Promise<ExecutionResult<{ inserted: number; classified: number }>> {
  try { if ((await readAgentPolicy(supabase, tenant.organizationId, tenant.businessId)).paused.has("social")) return { success: true, status: "paused", data: null }; }
  catch { return executionFailure("DATA_FAILED", "Agent settings could not be read. Please retry."); }
  const firecrawlKey = process.env['FIRECRAWL_API_KEY'];
  const aiKey = process.env['LOVABLE_API_KEY'];
  if (!firecrawlKey || !aiKey) {
    return executionFailure("MISSING_CONFIG", "Live search or AI is not configured. Ask the app owner to reconnect search and AI services.");
  }

  const [{ data: keywords, error: keywordsError }, { data: business, error: businessError }] = await Promise.all([
    supabase.from("org_monitor_keywords").select("keyword,kind").eq("organization_id", tenant.organizationId).eq("business_id", tenant.businessId),
    supabase.from("org_businesses").select("*").eq("organization_id", tenant.organizationId).eq("id", tenant.businessId).maybeSingle(),
  ]);

  if (keywordsError || businessError) return executionFailure("DATA_FAILED", "Listening settings could not be read. Please retry.");
  if (!business?.name?.trim() || !business.sector?.trim()) return executionFailure("MISSING_CONFIG", "Add your business name and sector in Settings before running Nova.");
  if (!keywords || keywords.length === 0) return executionFailure("MISSING_CONFIG", "Add at least one listening keyword in Settings before running Nova.");
  if (!business.id) return executionFailure("DATA_FAILED", "Business ownership could not be read.");

  return controlledExecution<{ inserted: number; classified: number }>(supabase, userId, business.id, "social", async () => {
  const firecrawl = new Firecrawl({ apiKey: firecrawlKey });
  const usage = createProviderUsage();
  const raw: RawMention[] = [];
  try {
    for (const k of keywords) raw.push(...(await sweepKeyword(firecrawl, k.keyword, usage)));
  } catch (error) { return providerFailure(error, "SEARCH_FAILED", usage); }

  // Drop URLs we already stored
  const urls = Array.from(new Set(raw.map((r) => r.external_url)));
  if (!urls.length) return { success: true, status: "no_results", data: { inserted: 0, classified: 0 }, usage };
  const { data: existing, error: existingError } = await supabase
    .from("org_mentions")
    .select("external_url")
    .eq("organization_id", tenant.organizationId).eq("business_id", tenant.businessId)
    .in("external_url", urls);
  if (existingError) return executionFailure("DATA_FAILED", "Existing mentions could not be checked. Please retry.", usage);
  const seen = new Set((existing ?? []).map((x) => x.external_url));

  const dedup = raw.filter((r, i, arr) => {
    if (seen.has(r.external_url)) return false;
    return arr.findIndex((x) => x.external_url === r.external_url) === i;
  });

  if (dedup.length === 0) return { success: true, status: "no_results", data: { inserted: 0, classified: 0 }, usage };

  // Classify + draft reply in one AI pass
  const gateway = createLovableAiGatewayProvider(aiKey);
  const businessCtx = `You reply on behalf of this business only:\n${businessBrainContext(business)}`;

  const batchInput = dedup
    .slice(0, 30)
    .map(
      (m, i) =>
        `[${i + 1}] platform=${m.platform} keyword="${m.matched_keyword}" url=${m.external_url}
title: ${m.title ?? "(none)"}
snippet: ${m.snippet}`,
    )
    .join("\n\n");

  let classified: z.infer<typeof ClassificationSchema>["items"] = [];
  try {
    usage.ai.calls++;
    const response = await generateText({
      model: gateway("google/gemini-2.5-flash"),
      system: `You are Nova, the Head of Social Intelligence. For each mention, classify sentiment/intent/urgency, score how valuable it is for the founder (0-100 combining relevance × intent × urgency), write a one-line summary, and draft a suggested public reply in the founder's voice. Replies must be short (max 60 words), warm, on-brand, and never sound like a bot.

${businessCtx}`,
      prompt: `Classify the mentions below. Return an item for each with matching external_url.

${STRUCTURED_OUTPUT_RULES}
Contract: {"items":[{"external_url":"one supplied URL","sentiment":"positive | neutral | negative | angry | excited | confused","intent":"purchase | question | complaint | praise | recommendation_request | comparison | support | spam | other","urgency":0,"score":0,"summary":"string","suggested_reply":"string"}]}
Every field is required. urgency and score are numbers from 0 to 100. Never create a mention or URL that was not supplied.

${batchInput}`,
    });
    recordAiResponse(usage, response);
    const output = normalizeStructuredOutput(response.text, ClassificationSchema, {
      prepare: value => Array.isArray(value) ? { items: value } : value,
    });
    classified = output.items;
    const classifiedUrls = new Set(classified.map(c => c.external_url));
    if (dedup.slice(0, 30).some(m => !classifiedUrls.has(m.external_url))) return executionFailure("AI_FAILED", "AI analysis was incomplete. No new mentions were saved. Please retry.", usage);
  } catch (err) {
    return providerFailure(err, "AI_FAILED", usage);
  }

  const byUrl = new Map(classified.map((c) => [c.external_url, c]));

  try { if ((await readAgentPolicy(supabase, tenant.organizationId, tenant.businessId)).paused.has("social")) return { success: true, status: "paused", data: null, usage }; }
  catch { return executionFailure("DATA_FAILED", "Agent settings could not be read. No new mentions were saved.", usage); }
  const rows = dedup.slice(0, 30).map((m) => {
    const c = byUrl.get(m.external_url);
    return {
      user_id: userId,
      organization_id: tenant.organizationId, business_id: tenant.businessId,
      platform: m.platform,
      external_url: m.external_url,
      author: m.author,
      title: m.title,
      snippet: m.snippet,
      matched_keyword: m.matched_keyword,
      sentiment: c?.sentiment ?? "neutral",
      intent: c?.intent ?? "other",
      urgency: c?.urgency ?? 20,
      score: c?.score ?? 30,
      summary: c?.summary ?? null,
      suggested_reply: c?.suggested_reply ?? null,
      status: "new" as const,
    };
  });

  // The stored lifecycle decides whether provider output may still be committed; late results are discarded.
  if (!(await executionStillRunning(supabase, executionId)))
    return {
      ...executionFailure("DATA_FAILED", "This run was already marked as having an unknown outcome before results arrived. No new mentions were saved; manual review is required.", usage),
      diagnostics: { usagePersistence: { status: "not_attempted" }, businessDataSaved: false, lateResultDiscarded: true },
    };
  const { error } = await supabase.from("org_mentions").insert(rows);
  if (error) return executionFailure("DATA_FAILED", "Mentions could not be saved. Please retry.", usage);

  await supabase.rpc("p2_log_agent", { p_business: tenant.businessId, p_agent: "social", p_action: "social_sweep", p_detail: `Swept ${keywords.length} keywords, ingested ${rows.length} new mentions.` });

  return { success: true, status: "success", data: { inserted: rows.length, classified: rows.length }, usage, diagnostics: { usagePersistence: { status: "not_attempted" }, businessDataSaved: true } };
  });
}

/** Standalone social sweeps use native run history and persist measured provider usage. */
export async function runSocialSweepForUser(
  supabase: SupabaseClient,
  userId: string,
  tenant: { organizationId: string; businessId: string },
): Promise<ExecutionResult<{ inserted: number; classified: number }>> {
  try {
    if ((await readAgentPolicy(supabase, tenant.organizationId, tenant.businessId)).paused.has("social")) return { success: true, status: "paused", data: null };
  } catch {
    return executionFailure("DATA_FAILED", "Agent settings could not be read. Please retry.");
  }
  try {
    const run = await orchestrate(supabase, { ...tenant, trigger: "user" }, "nova", "Standalone social intelligence sweep",
      (executionId) => runSocialSweepForUserRuntime(supabase, userId, tenant, executionId),
      { summarize: d => `Saved ${d.inserted} new classified mentions with draft replies only.` });
    return run.result ?? (run.status === "paused"
      ? { success: true, status: "paused", data: null }
      : executionFailure("DATA_FAILED", "The agent run did not start. No work was performed."));
  } catch {
    return executionFailure("DATA_FAILED", "The agent run could not be recorded. No work was started.");
  }
}

export async function regenerateReplyForMention(
  supabase: SupabaseClient,
  userId: string,
  mentionId: string,
  tone: string,
  tenant: { organizationId: string; businessId: string },
): Promise<ExecutionResult<{ suggested_reply: string }>> {
  try { if ((await readAgentPolicy(supabase, tenant.organizationId, tenant.businessId)).paused.has("social")) return { success: true, status: "paused", data: null }; }
  catch { return executionFailure("DATA_FAILED", "Agent settings could not be read. Please retry."); }
  const aiKey = process.env['LOVABLE_API_KEY'];
  if (!aiKey) return executionFailure("MISSING_CONFIG", "AI is not configured. Ask the app owner to reconnect AI services.");

  const [{ data: mention, error: mentionError }, { data: business, error: businessError }] = await Promise.all([
    supabase
      .from("org_mentions")
      .select("*")
      .eq("id", mentionId)
      .eq("organization_id", tenant.organizationId).eq("business_id", tenant.businessId)
      .maybeSingle(),
    supabase.from("org_businesses").select("*").eq("organization_id", tenant.organizationId).eq("id", tenant.businessId).maybeSingle(),
  ]);

  if (mentionError || businessError || !mention || (mention.business_id && mention.business_id !== tenant.businessId)) return executionFailure("DATA_FAILED", "The mention or business settings could not be read. Please retry.");
  if (!business?.name?.trim() || !business.sector?.trim()) return executionFailure("MISSING_CONFIG", "Add your business name and sector in Settings before generating replies.");

  const gateway = createLovableAiGatewayProvider(aiKey);
  let text: string;
  try { ({ text } = await generateText({
    model: gateway("google/gemini-2.5-flash"),
    system: `You are Nova, the Head of Social Intelligence. Draft ONE reply the founder can post. Max 60 words. Tone: ${tone}. Never sound like AI. No hashtags unless the platform expects them.

Business: ${business?.name ?? "our company"} — ${business?.sector ?? ""}
Voice: ${business?.voice_notes ?? "professional and warm"}`,
    prompt: `Platform: ${mention.platform}
Original post title: ${mention.title ?? "(none)"}
Original post: ${mention.snippet}
Author: ${mention.author ?? "unknown"}

Write the reply.`,
  })); } catch (error) { return providerFailure(error, "AI_FAILED"); }

  try { if ((await readAgentPolicy(supabase, tenant.organizationId, tenant.businessId)).paused.has("social")) return { success: true, status: "paused", data: null }; }
  catch { return executionFailure("DATA_FAILED", "Agent settings could not be read. No reply was saved."); }
  const reply = text.trim();
  const { data: updated, error: saveError } = await supabase
    .from("org_mentions")
    .update({ suggested_reply: reply })
    .eq("id", mentionId)
    .eq("organization_id", tenant.organizationId).eq("business_id", tenant.businessId).select("id");

  if (saveError || updated?.length !== 1) return executionFailure("DATA_FAILED", "The reply could not be saved. Please retry.");
  return { success: true, status: "success", data: { suggested_reply: reply } };
}
