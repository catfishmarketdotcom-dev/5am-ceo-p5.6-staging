// Pure rules for website discovery. No network, database or provider is used.
import { test, expect } from "bun:test";
import {
  validateWebsiteUrl, isPrivateAddress, sameSiteUrl, pickPages, parseRobots, robotsAllows, evidenceInPage, validateFindings, ExtractionSchema, DISCOVERY_LIMITS,
} from "./discovery";

test("a public https address is accepted and reduced to its home page", () => {
  expect(validateWebsiteUrl(" https://www.Fuur.ai/pricing?x=1#top ")).toEqual({ ok: true, origin: "https://www.fuur.ai", host: "www.fuur.ai", home: "https://www.fuur.ai/" });
});
test.each(["", "fuur.ai", "http://fuur.ai", "ftp://fuur.ai", "javascript:alert(1)", "https://", "https://fuur", "https://fu ur.ai", "https://fuur.a1", 42, null])("invalid address %p is rejected", (value) => {
  const r = validateWebsiteUrl(value);
  expect(r.ok).toBe(false);
});
test.each([
  "https://localhost", "https://127.0.0.1", "https://2130706433", "https://0x7f.0.0.1", "https://10.0.0.8/admin", "https://169.254.169.254/latest/meta-data",
  "https://[::1]", "https://[fd00::1]", "https://printer.local", "https://db.internal", "https://metadata.google.internal", "https://site.test",
  "https://user:secret@fuur.ai", "https://fuur.ai:8443", "https://service.corp", "https://hidden.onion",
])("private or internal address %p is refused as unsafe", (value) => {
  expect(validateWebsiteUrl(value)).toEqual({ ok: false, code: "UNSAFE_URL" });
});
test("private, loopback, link-local and reserved addresses are recognised", () => {
  for (const ip of ["10.1.2.3", "127.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fd12::1", "fe80::1", "::ffff:10.0.0.1", "not-an-ip"]) expect(isPrivateAddress(ip)).toBe(true);
  for (const ip of ["93.184.216.34", "172.32.0.1", "8.8.8.8", "2606:4700::1111"]) expect(isPrivateAddress(ip)).toBe(false);
});
test("only links on the same website are followed", () => {
  expect(sameSiteUrl("https://www.fuur.ai/", "/about/")).toBe("https://www.fuur.ai/about");
  expect(sameSiteUrl("https://www.fuur.ai/", "https://fuur.ai/pricing")).toBe("https://fuur.ai/pricing");
  expect(sameSiteUrl("https://www.fuur.ai/", "https://evil.example/about")).toBeNull();
  expect(sameSiteUrl("https://www.fuur.ai/", "http://www.fuur.ai/about")).toBeNull();
  expect(sameSiteUrl("https://www.fuur.ai/", "https://fuur.ai.evil.com/about")).toBeNull();
});
test("at most one About and one Pricing page are picked, only from the home page's own links", () => {
  const picked = pickPages("https://www.fuur.ai/", ["https://www.fuur.ai/blog", "https://evil.example/about", "/company", "/about", "https://www.fuur.ai/pricing/", "/plans", 7]);
  expect(picked).toEqual([{ kind: "about", url: "https://www.fuur.ai/company" }, { kind: "pricing", url: "https://www.fuur.ai/pricing" }]);
  expect(pickPages("https://www.fuur.ai/", ["/blog", "/contact"])).toEqual([]);
  expect(picked.length + 1).toBeLessThanOrEqual(DISCOVERY_LIMITS.maxPages);
});
test("robots rules: longest match wins, named group beats wildcard, empty file allows", () => {
  const rules = parseRobots("User-agent: *\nDisallow: /private\nAllow: /private/open\nDisallow: /*.pdf$\n\nUser-agent: FirecrawlAgent\nDisallow: /pricing\n");
  expect(robotsAllows(rules, "/")).toBe(true);
  expect(robotsAllows(rules, "/pricing")).toBe(false);
  expect(robotsAllows(rules, "/private", ["otherbot"])).toBe(false);
  expect(robotsAllows(rules, "/private/open/page", ["otherbot"])).toBe(true);
  expect(robotsAllows(rules, "/file.pdf", ["otherbot"])).toBe(false);
  expect(robotsAllows(parseRobots("User-agent: *\nDisallow: /"), "/")).toBe(false);
  expect(robotsAllows(parseRobots("User-agent: *\nDisallow:"), "/anything")).toBe(true);
  expect(robotsAllows(parseRobots(""), "/")).toBe(true);
});
test("a quote counts as evidence only when its words are on the page", () => {
  const page = "# About\n\nWe build **scheduling software** for [independent clinics](/clinics) — since 2020.";
  expect(evidenceInPage("We build scheduling software for independent clinics", page)).toBe(true);
  expect(evidenceInPage("we build SCHEDULING   software", page)).toBe(true);
  expect(evidenceInPage("We build accounting software for clinics", page)).toBe(false);
  expect(evidenceInPage("clinics", page)).toBe(false);
});
test("the extraction contract rejects unknown fields, bad confidence and missing values", () => {
  const ok = { field: "sector", value: "Software", evidence: "quote", source_url: "https://a.co/", confidence: 0.5 };
  expect(ExtractionSchema.safeParse({ findings: [ok] }).success).toBe(true);
  expect(ExtractionSchema.safeParse({ findings: [{ ...ok, field: "bank_details" }] }).success).toBe(false);
  expect(ExtractionSchema.safeParse({ findings: [{ ...ok, confidence: 7 }] }).success).toBe(false);
  expect(ExtractionSchema.safeParse({ findings: [{ ...ok, value: "  " }] }).success).toBe(false);
  expect(ExtractionSchema.safeParse([ok]).success).toBe(false);
});
test("findings without a quote, from an unread page or too long are set aside; unfound quotes are unverified; rival values conflict", () => {
  const pages = [{ url: "https://a.co/", markdown: "Acme sells garden tools from Leeds. We also have an office in York." }];
  const f = (o) => ({ field: "location", value: "Leeds", evidence: "Acme sells garden tools from Leeds", source_url: "https://a.co/", confidence: 0.9, ...o });
  const { findings, discarded } = validateFindings([
    f({}), f({ value: "York", evidence: "We also have an office in York", confidence: 0.4 }),
    f({ field: "sector", value: "Garden tools", evidence: "Acme is the leading garden tools brand" }),
    f({ field: "country", value: "UK", evidence: "" }),
    f({ field: "competitors", value: "Rival", source_url: "https://elsewhere.example/" }),
    f({ field: "competitors", value: "Rival", source_url: "https://a.co/unread" }),
    f({ field: "country", value: "x".repeat(101) }),
    f({ value: "leeds", confidence: 0.2 }),
  ], pages);
  expect(discarded).toBe(5);
  expect(findings.map((x) => [x.field_key, x.suggested_value, x.validation_status])).toEqual([
    ["location", "Leeds", "conflicting"], ["location", "York", "conflicting"], ["sector", "Garden tools", "unverified"],
  ]);
});
test("no more than the finding ceiling is ever kept", () => {
  const pages = [{ url: "https://a.co/", markdown: "The quick brown fox jumps over the lazy dog every single day." }];
  const many = Array.from({ length: 45 }, (_, i) => ({ field: "competitors", value: `Rival ${i}`, evidence: "The quick brown fox jumps", source_url: "https://a.co/", confidence: 0.5 }));
  const out = validateFindings(many, pages);
  expect(out.findings.length).toBe(DISCOVERY_LIMITS.maxFindings);
  expect(out.discarded).toBe(15);
});
