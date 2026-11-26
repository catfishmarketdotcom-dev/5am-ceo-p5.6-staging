/** Live database checks: run separately from mocked P0 suites with a minted temporary user. */
import { test, expect, beforeAll } from "bun:test";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const minted = JSON.parse(readFileSync(`${homedir()}/.cache/lovable-auth/session.json`, "utf8"));
const url = process.env['VITE_SUPABASE_URL'];
const key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
if (!url || !key) throw new Error("Live checks need the project's configured public connection.");
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${minted.session.access_token}` } } });
const userId = minted.session.user.id;
let businessId, secondBusinessId, organizationId;
const testDay = new Date(Date.UTC(2100, 0, 1) + Math.floor(Math.random() * 100000) * 86400000);
const day = testDay.toISOString().slice(0, 10);
const earlierDay = offset => new Date(testDay.getTime() - offset * 86400000).toISOString().slice(0, 10);
const output = { summary: "Database isolation check; not a generated brief", top_opportunity: "Unavailable", biggest_risk: "Unavailable", todays_three: [], revenue_snapshot: {}, opportunities: [], tasks: [{ title: "P1 transactional assignment", detail: "Isolation check", agent: "ceo", priority: 2 }] };
async function rpc(name, args) { const result = await client.rpc(name, args); if (result.error) throw new Error(`${name}: ${result.error.code}`); return result.data; }
beforeAll(async () => {
  organizationId = await rpc("p2_create_organization", { p_name: "P1 tenant regression", p_timezone: "UTC" });
  const { data, error } = await client.from("org_businesses").insert([
    { organization_id: organizationId, user_id: userId, name: "P1 Verification Business", sector: "SaaS" },
    { organization_id: organizationId, user_id: userId, name: "P1 Independent Business", sector: "Consulting" },
  ]).select("id");
  if (error || data?.length !== 2) throw new Error("Business test setup failed");
  businessId = data[0].id; secondBusinessId = data[1].id;
});

test("concurrent Scout claims have exactly one winner and a 900-second duration", async () => {
  const args = { p_user: userId, p_business: businessId, p_agent: "scout" };
  const results = await Promise.all(Array.from({ length: 6 }, () => rpc("p2_reserve_agent", args)));
  expect(results.filter(r => r.allowed)).toHaveLength(1);
  expect(results.filter(r => !r.allowed && !r.paused)).toHaveLength(5);
  const allowed = results.find(r => r.allowed);
  expect((Date.parse(allowed.nextAllowedAt) - Date.parse(allowed.lastStartedAt)) / 1000).toBe(900);
  expect(results.find(r => !r.allowed).retryAfterSeconds).toBeGreaterThan(0);
  await rpc("p2_finish_agent", { ...args, p_token: allowed.token, p_outcome: "failed" });
  expect((await rpc("p2_reserve_agent", args)).allowed).toBe(false);
});
test("Social and separate businesses have independent 900-second slots", async () => {
  const social = await rpc("p2_reserve_agent", { p_user: userId, p_business: businessId, p_agent: "social" });
  const other = await rpc("p2_reserve_agent", { p_user: userId, p_business: secondBusinessId, p_agent: "scout" });
  expect(social.allowed).toBe(true); expect(other.allowed).toBe(true);
  expect((Date.parse(social.nextAllowedAt) - Date.parse(social.lastStartedAt)) / 1000).toBe(900);
});
test("owner cannot forge another identity or mutate timing directly", async () => {
  const fake = randomUUID();
  expect((await client.rpc("p2_reserve_agent", { p_user: fake, p_business: businessId, p_agent: "scout" })).error?.code).toBe("42501");
  expect((await client.rpc("p2_reserve_agent", { p_user: userId, p_business: fake, p_agent: "scout" })).error?.code).toBe("42501");
  const { data: before } = await client.from("org_agent_execution_limits").select("next_allowed_at").eq("business_id", businessId).eq("agent_key", "scout").single();
  await client.from("org_agent_execution_limits").update({ next_allowed_at: new Date(0).toISOString() }).eq("business_id", businessId);
  const { data: after } = await client.from("org_agent_execution_limits").select("next_allowed_at").eq("business_id", businessId).eq("agent_key", "scout").single();
  expect(after.next_allowed_at).toBe(before.next_allowed_at);
  expect((await client.rpc("p2_admin_execution", { p_business: fake, p_agent: "scout", p_seconds: 0, p_reset: true, p_reason: "Isolation test" })).error?.code).toBe("42501");
  const { data } = await client.from("org_agent_execution_limits").select("organization_id").eq("business_id", businessId);
  expect(data.every(r => r.organization_id === organizationId)).toBe(true);
});
test("concurrent daily claims and commits persist one brief and one generated task", async () => {
  const args = { p_user: userId, p_business: businessId, p_date: day, p_regenerate: false };
  const claims = await Promise.all(Array.from({ length: 6 }, () => rpc("p2_claim_brief", args)));
  expect(claims.filter(c => c.status === "claimed")).toHaveLength(1);
  expect(claims.filter(c => c.status === "in_progress")).toHaveLength(5);
  const token = claims.find(c => c.status === "claimed").token;
  const commit = { p_user: userId, p_business: businessId, p_date: day, p_token: token, p_output: output };
  const results = await Promise.all([client.rpc("p2_commit_brief", commit), client.rpc("p2_commit_brief", commit)]);
  expect(results.filter(r => !r.error)).toHaveLength(1);
  expect(results.filter(r => r.error)).toHaveLength(1);
  const { data: briefs } = await client.from("org_briefs").select("id,brief_date").eq("user_id", userId).eq("brief_date", day);
  expect(briefs).toHaveLength(1); expect(briefs[0].brief_date).toBe(day);
  const { data: tasks } = await client.from("org_tasks").select("id").eq("brief_id", briefs[0].id);
  expect(tasks).toHaveLength(1);
  expect((await rpc("p2_claim_brief", args)).status).toBe("reused");
});
test("released claims retry and stale or missing tokens cannot commit", async () => {
  const args = { p_user: userId, p_business: businessId, p_date: earlierDay(1) };
  const first = await rpc("p2_claim_brief", { ...args, p_regenerate: false });
  await rpc("p2_release_brief", { ...args, p_token: first.token });
  const second = await rpc("p2_claim_brief", { ...args, p_regenerate: false });
  expect(second.status).toBe("claimed"); expect(second.token).not.toBe(first.token);
  expect((await client.rpc("p2_commit_brief", { ...args, p_token: first.token, p_output: output })).error).not.toBeNull();
  expect((await client.rpc("p2_commit_brief", { ...args, p_date: earlierDay(2), p_token: null, p_output: output })).error).not.toBeNull();
  await rpc("p2_release_brief", { ...args, p_token: second.token });
});
test("a child-write failure rolls the entire brief back", async () => {
  const args = { p_user: userId, p_business: businessId, p_date: earlierDay(3) };
  const claim = await rpc("p2_claim_brief", { ...args, p_regenerate: false });
  const invalid = { ...output, tasks: [{ title: "", detail: "Invalid", agent: "ceo", priority: 2 }] };
  expect((await client.rpc("p2_commit_brief", { ...args, p_token: claim.token, p_output: invalid })).error).not.toBeNull();
  const { data } = await client.from("org_briefs").select("id").eq("brief_date", args.p_date).eq("user_id", userId);
  expect(data).toHaveLength(0);
  await rpc("p2_release_brief", { ...args, p_token: claim.token });
});
test("canonical sources deduplicate concurrently and preserve reviewed/manual content", async () => {
  const source = "https://example.org/p1-source?a=1&b=2";
  const args = { p_user: userId, p_business: businessId, p_brief: null, p_items: [{ title: "Original finding", summary: "Original", source_agent: "scout", score: 50, source_url: `${source}&utm_source=test#top` }] };
  const results = await Promise.all(Array.from({ length: 6 }, () => rpc("p2_save_opportunities", args)));
  expect(results.reduce((sum, r) => sum + r.inserted, 0)).toBe(1);
  const { data } = await client.from("org_opportunities").select("*").eq("business_id", businessId).eq("source_url", source);
  expect(data).toHaveLength(1);
  await client.from("org_opportunities").update({ status: "reviewed", title: "Manually reviewed", summary: "Keep this", score: 88 }).eq("id", data[0].id);
  await rpc("p2_save_opportunities", { ...args, p_items: [{ ...args.p_items[0], title: "Replacement", summary: "Replace", score: 3, source_url: source }] });
  const { data: reviewed } = await client.from("org_opportunities").select("*").eq("id", data[0].id).single();
  expect(reviewed.title).toBe("Manually reviewed"); expect(reviewed.summary).toBe("Keep this"); expect(Number(reviewed.score)).toBe(88);
  expect(reviewed.status).toBe("reviewed"); expect(reviewed.brief_id).toBeNull();
  expect(Date.parse(reviewed.last_seen_at)).toBeGreaterThanOrEqual(Date.parse(reviewed.discovered_at));
});
test("regeneration preserves edited and completed tasks instead of replacing them", async () => {
  const { data: brief } = await client.from("org_briefs").select("id").eq("user_id", userId).eq("brief_date", day).single();
  const { data: task } = await client.from("org_tasks").select("id").eq("brief_id", brief.id).single();
  await client.from("org_tasks").update({ status: "done", title: "User-approved assignment" }).eq("id", task.id);
  const claim = await rpc("p2_claim_brief", { p_user: userId, p_business: businessId, p_date: day, p_regenerate: true });
  expect(await rpc("p2_commit_brief", { p_user: userId, p_business: businessId, p_date: day, p_token: claim.token, p_output: output })).toBe(brief.id);
  const { data: tasks } = await client.from("org_tasks").select("title,status").eq("brief_id", brief.id);
  expect(tasks).toHaveLength(1); expect(tasks[0].title).toBe("User-approved assignment"); expect(tasks[0].status).toBe("done");
});
test("database validates all five task statuses and refuses unsupported values", async () => {
  const { data: task, error } = await client.from("org_tasks").insert({ organization_id: organizationId, business_id: businessId, user_id: userId, title: "P1 state validation" }).select("id").single();
  expect(error).toBeNull();
  for (const status of ["pending", "in_progress", "blocked", "done", "archived"]) {
    expect((await client.from("org_tasks").update({ status }).eq("id", task.id)).error).toBeNull();
  }
  expect((await client.from("org_tasks").update({ status: "completed" }).eq("id", task.id)).error?.code).toBe("23514");
  expect((await client.from("profiles").update({ timezone: "Invalid/Zone" }).eq("id", userId)).error).not.toBeNull();
});