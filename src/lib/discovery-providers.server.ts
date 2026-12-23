/** Staging-only fixture adapter and prepared (not enabled) website reader. Gemini selection and live execution await D4-B approval. */
import { LIVE_APPROVED_HOSTS, hostApproved, isPrivateAddress, sameSiteUrl, validateWebsiteUrl } from "./discovery";
import type { DiscoveryPorts } from "./discovery.server";

export type DiscoveryMode = "fixture" | "off";
export function discoveryMode(): DiscoveryMode {
  const value = process.env["DISCOVERY_PROVIDER_MODE"];
  // D4 is not authorised. Even a mistaken "live" setting cannot enable real providers.
  const staging = process.env["VITE_SUPABASE_PROJECT_ID"] === "ycfgrzuiyebmnwksnekl";
  return staging && value === "fixture" ? "fixture" : "off";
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

/** Reads robots.txt without following redirects automatically: every hop is re-checked against the approved hosts and re-resolved. */
async function fetchRobots(origin: string, approved: readonly string[]): ReturnType<DiscoveryPorts["fetchRobots"]> {
  let target = `${origin}/robots.txt`;
  for (let hop = 0; hop < 3; hop++) {
    if (!hostApproved(target, approved)) return { status: "unavailable" };
    const addresses = await resolveHost(new URL(target).hostname);
    if (!addresses.length || addresses.some(isPrivateAddress)) return { status: "unavailable" };
    const response = await fetch(target, { redirect: "manual", headers: { "user-agent": "5amceo-discovery (robots check)" } });
    if (response.status >= 300 && response.status < 400) {
      const next = sameSiteUrl(`${origin}/`, response.headers.get("location") ?? "");
      const checked = next ? validateWebsiteUrl(next) : null;
      if (!next || !checked?.ok || !next.endsWith("/robots.txt")) return { status: "unavailable" };
      target = next;
      continue;
    }
    if (response.status >= 200 && response.status < 300) return { status: "found", text: (await response.text()).slice(0, 200000) };
    if (response.status === 404 || response.status === 410) return { status: "missing" };
    return { status: "unavailable" };
  }
  return { status: "unavailable" };
}

/** Fixed request options for one page read. Kept in one place so tests can prove exactly what would be sent. */
export function scrapeRequestBody(url: string) {
  return {
    url, formats: ["markdown", "links"], onlyMainContent: true,
    maxAge: 0, storeInCache: false, // always a fresh read; nothing reused from or added to the provider's cache
    proxy: "basic", skipTlsVerification: false, blockAds: true, timeout: 30000,
  };
}

/**
 * Prepared website reader for the approved Fuur.ai hosts only. NOT called by the app: live discovery stays blocked until D4-B approval.
 * It cannot stop the remote reader following a redirect; it reports where the page ended up so the engine can discard anything off the approved hosts.
 * D4-B must also supply a separately approved Gemini extraction adapter after fresh model verification.
 */
export async function prepareLiveWebsiteReader(): Promise<Pick<DiscoveryPorts, "resolveHost" | "fetchRobots" | "scrape" | "approvedHosts"> | null> {
  const firecrawlKey = process.env["FIRECRAWL_API_KEY"];
  if (!firecrawlKey) return null;
  // The project's verified Firecrawl connection is direct API mode. Never mix it with a connector gateway credential.
  if (!firecrawlKey.startsWith("fc-")) return null;
  const approved: readonly string[] = LIVE_APPROVED_HOSTS;
  return {
    approvedHosts: approved,
    resolveHost,
    fetchRobots: (origin) => fetchRobots(origin, approved),
    async scrape(url) {
      if (!hostApproved(url, approved)) throw new Error("Address is not approved");
      const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${firecrawlKey}` },
        body: JSON.stringify(scrapeRequestBody(url)),
      });
      if (!response.ok) { console.error(`Website reader failed (${response.status}).`); throw new Error("Website could not be read"); }
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || !("success" in body) || body.success !== true || !("data" in body) || !body.data || typeof body.data !== "object") throw new Error("Website response did not match its contract");
      const data = body.data;
      const metadata = "metadata" in data && data.metadata && typeof data.metadata === "object" ? data.metadata : null;
      // sourceURL is the address that was asked for; url is where the page ended up after redirects. Both are required.
      const requestedUrl = metadata && "sourceURL" in metadata && typeof metadata.sourceURL === "string" ? metadata.sourceURL : undefined;
      const finalUrl = metadata && "url" in metadata && typeof metadata.url === "string" ? metadata.url : undefined;
      const statusCode = metadata && "statusCode" in metadata && typeof metadata.statusCode === "number" ? metadata.statusCode : undefined;
      if (!requestedUrl || !finalUrl || statusCode === undefined) throw new Error("Website response did not identify the page");
      return {
        markdown: "markdown" in data && typeof data.markdown === "string" ? data.markdown : "",
        links: "links" in data && Array.isArray(data.links) ? data.links.filter((link): link is string => typeof link === "string") : [],
        finalUrl, requestedUrl, statusCode,
      };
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
