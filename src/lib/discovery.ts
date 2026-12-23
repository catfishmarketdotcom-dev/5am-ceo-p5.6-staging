/** Client-safe website discovery contract: fields, URL safety, robots rules and evidence checks. No I/O here. */
import { z } from "zod";

export const discoveryFields = [
  { key: "sector", label: "Industry", max: 200 },
  { key: "country", label: "Country", max: 100 },
  { key: "location", label: "Location", max: 200 },
  { key: "operating_model", label: "Operating model", max: 200 },
  { key: "products_services", label: "Products and services", max: 2000 },
  { key: "target_customers", label: "Target customers", max: 2000 },
  { key: "competitors", label: "Competitors", max: 2000 },
  { key: "marketing_strategy", label: "Marketing strategy", max: 2000 },
  { key: "voice_notes", label: "Brand voice", max: 2000 },
] as const;
export type DiscoveryFieldKey = (typeof discoveryFields)[number]["key"];
export const discoveryFieldKeys = discoveryFields.map((f) => f.key) as [DiscoveryFieldKey, ...DiscoveryFieldKey[]];
export function discoveryField(key: string) {
  return discoveryFields.find((f) => f.key === key) ?? null;
}

/** Hard per-run ceilings. The database enforces the per-day run ceilings. */
export const DISCOVERY_LIMITS = {
  maxPages: 3,
  maxScrapeAttempts: 5,
  maxAiCalls: 1,
  maxPageChars: 8000,
  maxPromptChars: 28000,
  maxInputTokens: 30000,
  maxOutputTokens: 4096,
  maxFindings: 30,
  runsPerBusinessPerDay: 5,
  runsPerOrganizationPerDay: 20,
  duplicateWindowMinutes: 10,
} as const;

/** D4 live reads are limited to exactly these hosts. Changing this list needs separate owner approval. */
export const LIVE_APPROVED_HOSTS = ["www.fuur.ai", "fuur.ai"] as const;
/** True only for a plain https address, default port, no credentials, on one of the approved hosts (exact match, no subdomains). */
export function hostApproved(candidate: string, approved: readonly string[]): boolean {
  let url: URL;
  try { url = new URL(candidate); } catch { return false; }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  return approved.includes(url.hostname.toLowerCase().replace(/\.$/, ""));
}

export type DiscoveryCode =
  | "INVALID_URL" | "UNSAFE_URL" | "HOST_NOT_APPROVED" | "NOT_ENABLED" | "MISSING_CONFIG" | "ROBOTS_DISALLOWED" | "ROBOTS_UNAVAILABLE"
  | "SCRAPE_FAILED" | "AI_FAILED" | "AI_OUTPUT_INVALID" | "USAGE_LIMIT" | "DATA_FAILED" | "LATE_RESULT_DISCARDED" | "UNEXPECTED";

export type DiscoveryResult =
  | { status: "completed"; runId: string; findings: number; discarded: number }
  | { status: "no_findings"; runId: string; discarded: number }
  | { status: "in_progress"; runId: string }
  | { status: "duplicate"; runId: string; retryAt: string }
  | { status: "limit_reached"; scope: "business" | "organization"; limit: number; retryAt: string }
  | { status: "failed"; code: DiscoveryCode; message: string; runId?: string; accounting?: "saved" | "not_saved" };

export const discoveryMessages: Record<DiscoveryCode, string> = {
  INVALID_URL: "Enter a full public website address starting with https://.",
  UNSAFE_URL: "That address points to a private or internal location and cannot be read.",
  HOST_NOT_APPROVED: "Only the approved website can be read in this environment. Nothing was contacted.",
  NOT_ENABLED: "Website discovery is not switched on for this environment yet. Nothing was contacted.",
  MISSING_CONFIG: "Website reading or AI is not configured. Ask the app owner to reconnect those services.",
  ROBOTS_DISALLOWED: "This website asks automated readers not to read its home page, so nothing was read.",
  ROBOTS_UNAVAILABLE: "The website's access rules could not be checked, so nothing was read. Try again later.",
  SCRAPE_FAILED: "The website could not be read. Nothing was saved.",
  AI_FAILED: "The AI service did not complete the analysis. Nothing was saved.",
  AI_OUTPUT_INVALID: "The analysis came back in an unusable form. Nothing was saved.",
  USAGE_LIMIT: "This run reached its usage ceiling before finishing. Nothing was saved.",
  DATA_FAILED: "The result could not be saved. Please retry.",
  LATE_RESULT_DISCARDED: "The run took too long and was closed. The late result was discarded.",
  UNEXPECTED: "Discovery stopped unexpectedly. Nothing was saved.",
};

const blockedSuffixes = ["localhost", "local", "localdomain", "internal", "intranet", "lan", "home", "corp", "test", "example", "invalid", "onion", "arpa"];

export type CheckedUrl = { ok: true; origin: string; host: string; home: string } | { ok: false; code: "INVALID_URL" | "UNSAFE_URL" };

/** Accept only a plain public https hostname. IP literals, ports, credentials and internal names are refused. */
export function validateWebsiteUrl(input: unknown): CheckedUrl {
  if (typeof input !== "string") return { ok: false, code: "INVALID_URL" };
  const text = input.trim();
  if (!text || text.length > 500 || /[\s\\]/.test(text) || !/^https:\/\//i.test(text)) return { ok: false, code: "INVALID_URL" };
  let url: URL;
  try { url = new URL(text); } catch { return { ok: false, code: "INVALID_URL" }; }
  if (url.protocol !== "https:") return { ok: false, code: "INVALID_URL" };
  if (url.username || url.password || url.port) return { ok: false, code: "UNSAFE_URL" };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") || /^[0-9.]+$/.test(host) || /^0x/i.test(host)) return { ok: false, code: "UNSAFE_URL" };
  const labels = host.split(".");
  if (labels.length < 2) return { ok: false, code: "UNSAFE_URL" };
  if (host.length > 253 || labels.some((l) => !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return { ok: false, code: "INVALID_URL" };
  const tld = labels[labels.length - 1] ?? "";
  if (blockedSuffixes.includes(tld)) return { ok: false, code: "UNSAFE_URL" };
  if (!/^([a-z]{2,24}|xn--[a-z0-9-]{2,59})$/.test(tld)) return { ok: false, code: "INVALID_URL" };
  return { ok: true, origin: `https://${host}`, host, home: `https://${host}/` };
}

/** True for loopback, private, link-local, carrier, documentation, multicast and reserved addresses. */
export function isPrivateAddress(ip: string): boolean {
  const value = ip.trim().toLowerCase();
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
  if (v4) {
    const [a, b, c] = [Number(v4[1]), Number(v4[2]), Number(v4[3])];
    if ([a, b, c, Number(v4[4])].some((n) => n > 255)) return true;
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2))
      || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
  }
  if (!value.includes(":")) return true; // not an address we recognise: refuse
  const mapped = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(value);
  if (mapped?.[1]) return isPrivateAddress(mapped[1]);
  return !/^[23][0-9a-f]{0,3}:/.test(value) || value === "::" || value === "::1" || /^f[cd]/.test(value) || /^fe[89ab]/.test(value) || value.startsWith("ff")
    || value.startsWith("::ffff:") || value.startsWith("64:ff9b:") || value.startsWith("2001:db8:");
}

function siteKey(host: string) { return host.toLowerCase().replace(/^www\./, ""); }
/** Same website, ignoring a leading www. Returns the clean https address, or null when it is elsewhere or unsafe. */
export function sameSiteUrl(home: string, candidate: string): string | null {
  let url: URL;
  try { url = new URL(candidate, home); } catch { return null; }
  const checked = validateWebsiteUrl(`https://${url.host}`);
  if (url.username || url.password || url.protocol !== "https:" || !checked.ok || siteKey(checked.host) !== siteKey(new URL(home).hostname)) return null;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  return `${checked.origin}${path}`;
}

export type PageKind = "home" | "about" | "pricing";
const pagePatterns: Array<[Exclude<PageKind, "home">, RegExp]> = [
  ["about", /^\/(about|about-us|company|our-story|who-we-are)$/i],
  ["pricing", /^\/(pricing|plans|prices)$/i],
];
/** At most one About and one Pricing page, taken only from links the home page actually contains. */
export function pickPages(home: string, links: readonly unknown[]): Array<{ kind: Exclude<PageKind, "home">; url: string }> {
  const picked: Array<{ kind: Exclude<PageKind, "home">; url: string }> = [];
  for (const [kind, pattern] of pagePatterns) {
    for (const link of links) {
      if (typeof link !== "string") continue;
      const url = sameSiteUrl(home, link);
      if (url && pattern.test(new URL(url).pathname)) { picked.push({ kind, url }); break; }
    }
  }
  return picked;
}

export type RobotsRules = Array<{ agents: string[]; rules: Array<{ allow: boolean; pattern: string }> }>;
export function parseRobots(text: string): RobotsRules {
  const groups: RobotsRules = [];
  let current: RobotsRules[number] | null = null;
  let lastWasAgent = false;
  for (const raw of text.slice(0, 200000).split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const split = line.indexOf(":");
    if (split < 1) continue;
    const key = line.slice(0, split).trim().toLowerCase();
    const value = line.slice(split + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === "allow" || key === "disallow") && current) {
      lastWasAgent = false;
      if (value) current.rules.push({ allow: key === "allow", pattern: value });
    } else lastWasAgent = false;
  }
  return groups;
}
function robotsPattern(pattern: string) {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern).split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}
/** Longest matching rule wins; a tie allows. A named group for our reader takes precedence over the wildcard group. */
export function robotsAllows(rules: RobotsRules, path: string, agents: readonly string[] = ["firecrawlagent", "firecrawl"]): boolean {
  const named = rules.filter((g) => g.agents.some((a) => agents.includes(a)));
  const groups = named.length ? named : rules.filter((g) => g.agents.includes("*"));
  let best: { allow: boolean; length: number } | null = null;
  for (const rule of groups.flatMap((g) => g.rules)) {
    if (!robotsPattern(rule.pattern).test(path)) continue;
    if (!best || rule.pattern.length > best.length || (rule.pattern.length === best.length && rule.allow)) best = { allow: rule.allow, length: rule.pattern.length };
  }
  return best ? best.allow : true;
}

/** Compare quotes and pages on words only, so formatting differences do not hide or invent a match. */
export function normalizeEvidence(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-")
    .replace(/[*_`#>|~]/g, "")
    .replace(/\s+/g, " ").trim().toLowerCase();
}
export function evidenceInPage(snippet: string, page: string): boolean {
  const quote = normalizeEvidence(snippet);
  return quote.length >= 12 && normalizeEvidence(page).includes(quote);
}

export const ExtractionSchema = z.object({
  findings: z.array(z.object({
    field: z.enum(discoveryFieldKeys),
    value: z.string().trim().min(1).max(2000),
    evidence: z.string().max(2000),
    source_url: z.string().max(2000),
    confidence: z.number().min(0).max(1),
  })).max(60),
});
export type ExtractedFinding = z.infer<typeof ExtractionSchema>["findings"][number];
export type ValidatedFinding = {
  field_key: DiscoveryFieldKey; suggested_value: string; evidence_snippet: string; source_url: string;
  confidence: number; validation_status: "verified" | "unverified" | "conflicting";
  /** Fingerprint of the page text the quote was checked against. Set by the server engine before sealing. */
  page_sha256?: string;
};

/**
 * Keep only findings that cite a page we read and quote something from it. A quote that is not on its page is kept as
 * "unverified" (it can be edited or rejected, never accepted as-is). Different values for one field are flagged as conflicting.
 */
export function validateFindings(extracted: readonly ExtractedFinding[], pages: ReadonlyArray<{ url: string; markdown: string }>): { findings: ValidatedFinding[]; discarded: number } {
  const byUrl = new Map(pages.map((p) => [p.url, p.markdown]));
  const home = pages[0]?.url ?? "";
  const kept = new Map<string, ValidatedFinding>();
  let discarded = 0;
  for (const item of extracted) {
    const spec = discoveryField(item.field);
    const value = item.value.trim();
    const evidence = item.evidence.trim().slice(0, 600);
    const source = home ? sameSiteUrl(home, item.source_url) : null;
    const page = source ? byUrl.get(source) : undefined;
    if (!spec || value.length > spec.max || evidence.length < 12 || !source || page === undefined) { discarded++; continue; }
    const key = `${item.field}\u0000${value.toLowerCase()}`;
    const finding: ValidatedFinding = {
      field_key: item.field, suggested_value: value, evidence_snippet: evidence, source_url: source,
      confidence: Math.round(item.confidence * 100) / 100, validation_status: evidenceInPage(evidence, page) ? "verified" : "unverified",
    };
    const existing = kept.get(key);
    if (existing) { discarded++; if (rank(finding) > rank(existing)) kept.set(key, finding); }
    else kept.set(key, finding);
  }
  let findings = [...kept.values()].sort((a, b) => rank(b) - rank(a));
  if (findings.length > DISCOVERY_LIMITS.maxFindings) { discarded += findings.length - DISCOVERY_LIMITS.maxFindings; findings = findings.slice(0, DISCOVERY_LIMITS.maxFindings); }
  const verifiedPerField = new Map<string, number>();
  for (const f of findings) if (f.validation_status === "verified") verifiedPerField.set(f.field_key, (verifiedPerField.get(f.field_key) ?? 0) + 1);
  for (const f of findings) if (f.validation_status === "verified" && (verifiedPerField.get(f.field_key) ?? 0) > 1) f.validation_status = "conflicting";
  return { findings, discarded };
}
function rank(f: ValidatedFinding) { return (f.validation_status === "unverified" ? 0 : 10) + f.confidence; }
