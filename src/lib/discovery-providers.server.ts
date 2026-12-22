/** Provider adapters for website discovery. Live adapters are used only when the environment explicitly enables them. */
import { isPrivateAddress, sameSiteUrl, validateWebsiteUrl } from "./discovery";
import type { DiscoveryPorts } from "./discovery.server";

export const DISCOVERY_MODEL = "google/gemini-3.8-flash";
/** Catalogue credits per token for the model above at the time of writing; used only for labelled estimates. */
const PRICING = { input: 0.000003, output: 0.000015 };

export type DiscoveryMode = "live" | "fixture" | "off";
export function discoveryMode(): DiscoveryMode {
  const value = process.env["DISCOVERY_PROVIDER_MODE"];
  return value === "live" || value === "fixture" ? value : "off";
}

async function resolveHost(host: string): Promise<string[]> {
  const addresses: string[] = [];
  for (const type of ["A", "AAAA"]) {
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: "application/dns-json" } });
    if (!response.ok) throw new Error("Address lookup failed");
    const body: unknown = await response.json();
    const answers = body && typeof body === "object" && "Answer" in body && Array.isArray(body.Answer) ? body.Answer : [];
    for (const answer of answers) {
      if (answer && typeof answer === "object" && "type" in answer && (answer.type === 1 || answer.type === 28) && "data" in answer && typeof answer.data === "string") addresses.push(answer.data);
    }
  }
  return addresses;
}

async function fetchRobots(origin: string): ReturnType<DiscoveryPorts["fetchRobots"]> {
  let target = `${origin}/robots.txt`;
  for (let hop = 0; hop < 3; hop++) {
    const response = await fetch(target, { redirect: "manual", headers: { "user-agent": "5amceo-discovery (robots check)" } });
    if (response.status >= 300 && response.status < 400) {
      const next = sameSiteUrl(`${origin}/`, response.headers.get("location") ?? "");
      const checked = next ? validateWebsiteUrl(next) : null;
      if (!next || !checked?.ok || !next.endsWith("/robots.txt")) return { status: "unavailable" };
      const addresses = await resolveHost(checked.host);
      if (!addresses.length || addresses.some(isPrivateAddress)) return { status: "unavailable" };
      target = next;
      continue;
    }
    if (response.status >= 200 && response.status < 300) return { status: "found", text: (await response.text()).slice(0, 200000) };
    if (response.status >= 400 && response.status < 500) return { status: "missing" };
    return { status: "unavailable" };
  }
  return { status: "unavailable" };
}

/** Real providers. Returns null when a credential is missing; nothing is contacted in that case. */
export async function liveDiscoveryPorts(): Promise<DiscoveryPorts | null> {
  const firecrawlKey = process.env["FIRECRAWL_API_KEY"];
  if (!firecrawlKey || !process.env["LOVABLE_API_KEY"]) return null;
  const { default: Firecrawl } = await import("@mendable/firecrawl-js");
  const { streamChatCompletion } = await import("@lovable.dev/ai-gateway");
  const firecrawl = new Firecrawl({ apiKey: firecrawlKey });
  return {
    mode: "live", model: DISCOVERY_MODEL, pricing: PRICING, resolveHost, fetchRobots,
    async scrape(url) {
      const page = await firecrawl.scrape(url, { formats: ["markdown", "links"], onlyMainContent: true });
      return { markdown: page.markdown ?? "", links: page.links ?? [], finalUrl: page.metadata?.url };
    },
    async extract({ system, prompt, maxOutputTokens }) {
      const stream = await streamChatCompletion({
        model: DISCOVERY_MODEL,
        messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
        max_tokens: maxOutputTokens,
        stream_options: { include_usage: true },
      });
      let text = "";
      let inputTokens: number | null = null;
      let outputTokens: number | null = null;
      for await (const event of stream) {
        if (!("choices" in event)) continue;
        const delta = event.choices[0]?.delta.content;
        if (typeof delta === "string") text += delta;
        if (event.usage) { inputTokens = event.usage.prompt_tokens; outputTokens = event.usage.completion_tokens; }
      }
      return { text, inputTokens, outputTokens };
    },
  };
}

const FIXTURE_NOTE = "Synthetic fixture page for staging tests. No real website was contacted and nothing here describes a real company.";
const fixturePages: Record<string, string> = {
  "/": `# Fixture Company\n\n${FIXTURE_NOTE}\n\nFixture Company builds scheduling software for independent clinics. Our head office is in Lagos, Nigeria. We also list a registered office in Accra, Ghana.\n\n[About](/about) · [Pricing](/pricing)`,
  "/about": `# About Fixture Company\n\n${FIXTURE_NOTE}\n\nWe serve clinic owners and practice managers with fewer than fifty staff. We write in a plain, calm and practical voice.`,
  "/pricing": `# Pricing\n\n${FIXTURE_NOTE}\n\nStarter plan at 20 dollars per month and a Clinic plan at 60 dollars per month, billed monthly as a subscription.`,
};
/** Staging fixture mode: fixed synthetic pages and a fixed synthetic analysis. No network request is made. */
export function fixtureDiscoveryPorts(): DiscoveryPorts {
  let origin = "";
  return {
    mode: "fixture", model: "fixture", pricing: null,
    async resolveHost() { return ["203.0.114.10"]; },
    async fetchRobots(o) { origin = o; return { status: "found", text: "User-agent: *\nDisallow: /admin\n" }; },
    async scrape(url) {
      const path = new URL(url).pathname.replace(/\/+$/, "") || "/";
      const markdown = fixturePages[path];
      if (!markdown) throw new Error("Fixture page missing");
      return { markdown, links: path === "/" ? [`${origin}/about`, `${origin}/pricing`, "https://elsewhere.example/about"] : [] };
    },
    async extract() {
      const at = (path: string) => `${origin}${path}`;
      return {
        inputTokens: null, outputTokens: null,
        text: JSON.stringify({ findings: [
          { field: "sector", value: "Scheduling software for independent clinics", evidence: "Fixture Company builds scheduling software for independent clinics", source_url: at("/"), confidence: 0.92 },
          { field: "location", value: "Lagos, Nigeria", evidence: "Our head office is in Lagos, Nigeria", source_url: at("/"), confidence: 0.8 },
          { field: "location", value: "Accra, Ghana", evidence: "We also list a registered office in Accra, Ghana", source_url: at("/"), confidence: 0.55 },
          { field: "target_customers", value: "Clinic owners and practice managers with fewer than fifty staff", evidence: "We serve clinic owners and practice managers with fewer than fifty staff", source_url: at("/about"), confidence: 0.88 },
          { field: "voice_notes", value: "Plain, calm and practical", evidence: "We write in a plain, calm and practical voice", source_url: at("/about"), confidence: 0.75 },
          { field: "products_services", value: "Starter plan (20 dollars per month) and Clinic plan (60 dollars per month)", evidence: "Starter plan at 20 dollars per month and a Clinic plan at 60 dollars per month", source_url: at("/pricing"), confidence: 0.85 },
          { field: "operating_model", value: "Monthly subscription", evidence: "billed monthly as a subscription", source_url: at("/pricing"), confidence: 0.7 },
          { field: "competitors", value: "Acme Scheduling", evidence: "Unlike Acme Scheduling, we focus on clinics", source_url: at("/"), confidence: 0.6 },
          { field: "country", value: "Nigeria", evidence: "", source_url: at("/"), confidence: 0.5 },
          { field: "marketing_strategy", value: "Partner referrals", evidence: "We grow through partner referrals", source_url: "https://elsewhere.example/about", confidence: 0.5 },
        ] }),
      };
    },
  };
}
