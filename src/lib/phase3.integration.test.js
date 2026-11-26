/** Live isolation checks: two businesses in one organisation. Fixtures are additive and labelled P3. */
import { test, expect, beforeAll } from "bun:test";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createClient } from "@supabase/supabase-js";

const session = JSON.parse(readFileSync(process.env['P3_SESSION_PATH'] ?? `${homedir()}/.cache/lovable-auth/session.json`, "utf8"));
const url = process.env['VITE_SUPABASE_URL']; const key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
if (!url || !key) throw new Error("P3 tests need backend env");
const c = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.session.access_token}` } } });
const uid = session.session.user.id;
let org, A, B, archived;
const ok = (r, m) => { if (r.error) throw new Error(`${m}: ${r.error.code} ${r.error.message}`); return r.data; };

beforeAll(async () => {
  org = ok(await c.rpc("p2_create_organization", { p_name: "P3 Isolation Org", p_timezone: "UTC" }), "org");
  const b = ok(await c.from("org_businesses").insert([{ organization_id: org, user_id: uid, name: "P3 Business A", sector: "SaaS" }, { organization_id: org, user_id: uid, name: "P3 Business B", sector: "Retail" }, { organization_id: org, user_id: uid, name: "P3 Archived", sector: "Food" }]).select("id,name").order("name"), "biz");
  [A, archived, B] = [b.find(x => x.name.endsWith("A")).id, b.find(x => x.name.endsWith("Archived")).id, b.find(x => x.name.endsWith(" B")).id];
  ok(await c.from("org_tasks").insert({ organization_id: org, business_id: A, user_id: uid, title: "P3 A task" }), "task");
  ok(await c.from("org_mentions").insert({ organization_id: org, business_id: A, user_id: uid, platform: "reddit", external_url: "https://example.com/p3-a", snippet: "P3 A mention" }), "mention");
  ok(await c.from("org_monitor_keywords").insert({ organization_id: org, business_id: A, user_id: uid, keyword: "p3-alpha", kind: "brand" }), "kw");
  ok(await c.from("org_business_knowledge").insert({ organization_id: org, business_id: A, user_id: uid, title: "P3 A memo", content: "secret A" }), "kn");
  ok(await c.from("org_agent_settings").insert({ organization_id: org, business_id: A, user_id: uid, agent: "scout", enabled: false }), "setting");
  ok(await c.from("org_businesses").update({ archived_at: new Date().toISOString() }).eq("id", archived), "archive");
});

for (const [table, col] of [["org_tasks","title"],["org_mentions","snippet"],["org_monitor_keywords","keyword"],["org_business_knowledge","title"]])
  test(`${table} created for business A is not returned when scoped to business B`, async () => {
    expect(ok(await c.from(table).select(col).eq("organization_id", org).eq("business_id", B), table)).toEqual([]);
    expect(ok(await c.from(table).select(col).eq("organization_id", org).eq("business_id", A), table).length).toBe(1);
  });
test("records without a business are rejected", async () => {
  expect((await c.from("org_tasks").insert({ organization_id: org, user_id: uid, title: "no business" })).error?.code).toBe("23502");
});
test("a record cannot be moved from business A to B", async () => {
  expect((await c.from("org_tasks").update({ business_id: B }).eq("organization_id", org).eq("business_id", A)).error?.code).toBe("42501");
});
test("same keyword may exist independently in both businesses", async () => {
  expect((await c.from("org_monitor_keywords").insert({ organization_id: org, business_id: B, user_id: uid, keyword: "p3-alpha", kind: "brand" })).error).toBeNull();
});
test("archived business is read-only", async () => {
  expect((await c.from("org_tasks").insert({ organization_id: org, business_id: archived, user_id: uid, title: "late" })).error?.message).toMatch(/archived/);
});
test("archived business cannot run agents", async () => {
  expect((await c.rpc("p2_reserve_agent", { p_user: uid, p_business: archived, p_agent: "scout" })).error).not.toBeNull();
});
test("business A's agent pause does not pause business B", async () => {
  const r = ok(await c.rpc("p2_reserve_agent", { p_user: uid, p_business: B, p_agent: "research" }), "reserve B");
  expect(r).toBeTruthy();
  const a = await c.from("org_agent_settings").select("business_id").eq("organization_id", org).eq("agent", "scout");
  expect(ok(a, "settings").map(x => x.business_id)).toEqual([A]);
});
test("brief for business A is invisible from business B", async () => {
  const day = `${2300 + Math.floor(Math.random() * 200)}-01-01`;
  const claim = ok(await c.rpc("p2_claim_brief", { p_user: uid, p_business: A, p_date: day, p_regenerate: false }), "claim");
  ok(await c.rpc("p2_commit_brief", { p_user: uid, p_business: A, p_date: day, p_token: claim.token, p_output: { summary: "P3 fixture", todays_three: [], revenue_snapshot: {}, opportunities: [], tasks: [{ title: "P3 generated", detail: "x", agent: "ceo", priority: 2 }] } }), "commit");
  expect(ok(await c.from("org_briefs").select("id").eq("business_id", B), "b").length).toBe(0);
  expect(ok(await c.from("org_tasks").select("title").eq("business_id", B).eq("title", "P3 generated"), "t")).toEqual([]);
  expect(ok(await c.from("org_tasks").select("title").eq("business_id", A).eq("title", "P3 generated"), "t").length).toBe(1);
});
