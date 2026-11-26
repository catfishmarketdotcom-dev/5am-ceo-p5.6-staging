/** Real authenticated Data API/RPC checks; no mocked providers or fabricated AI outputs. */
import { test, expect, beforeAll } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const ownerSession = JSON.parse(readFileSync(process.env['P2_OWNER_SESSION_PATH'] ?? `${homedir()}/.cache/lovable-auth/session.json`, "utf8"));
const memberSession = JSON.parse(readFileSync(process.env['P2_MEMBER_SESSION_PATH'] ?? `${homedir()}/.cache/lovable-auth/session.json`, "utf8"));
const url = process.env['VITE_SUPABASE_URL']; const key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
if (!url || !key || ownerSession.session.user.id === memberSession.session.user.id) throw new Error("P2 tests require two separate managed test sessions.");
function make(session) { return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${session.session.access_token}` } } }); }
const owner = make(ownerSession); const member = make(memberSession);
const ownerId = ownerSession.session.user.id; const memberId = memberSession.session.user.id;
let orgA, orgB, businessA, businessA2, businessB, taskA, invitation;
async function rpc(client, name, args) { const r = await client.rpc(name, args); if (r.error) throw new Error(`${name}: ${r.error.code} ${r.error.message}`); return r.data; }
async function change(role, status = "active") { return rpc(owner, "p2_change_membership", { p_org: orgA, p_user: memberId, p_role: role, p_status: status }); }
const day = `${2200 + Math.floor(Math.random()*300)}-01-01`;
const output = { summary: "Database integrity fixture, not an AI-generated brief", todays_three: [], revenue_snapshot: {}, opportunities: [], tasks: [{ title: "Generated integrity task", detail: "Real transactional persistence check", agent: "ceo", priority: 2 }] };
beforeAll(async () => {
  orgA = await rpc(owner, "p2_create_organization", { p_name: "P2 Organisation A", p_timezone: "UTC" });
  orgB = await rpc(member, "p2_create_organization", { p_name: "P2 Organisation B", p_timezone: "UTC" });
  const a = await owner.from("org_businesses").insert([{ organization_id: orgA, user_id: ownerId, name: "P2 A Business", sector: "SaaS" }, { organization_id: orgA, user_id: ownerId, name: "P2 A Second Business", sector: "Consulting" }]).select("id");
  if (a.error || a.data?.length !== 2) throw new Error("A business setup failed");
  businessA = a.data[0].id; businessA2 = a.data[1].id;
  const b = await member.from("org_businesses").insert({ organization_id: orgB, user_id: memberId, name: "P2 B Private Business", sector: "SaaS" }).select("id").single();
  if (b.error) throw new Error("B business setup failed"); businessB = b.data.id;
  const task = await owner.from("org_tasks").insert({ organization_id: orgA, business_id: businessA, user_id: ownerId, title: "A private task" }).select("id").single();
  if (task.error) throw new Error("A task setup failed"); taskA = task.data.id;
  if (process.env['P2_FIXTURE_PATH']) writeFileSync(process.env['P2_FIXTURE_PATH'],JSON.stringify({ orgA,orgB,businessA,businessA2,businessB,taskA }));
});

test("organisation A cannot list or read B records by manipulated organisation and business IDs", async () => {
  expect((await owner.from("org_businesses").select("id").eq("organization_id",orgB)).data).toEqual([]);
  expect((await owner.from("org_businesses").select("id").eq("id",businessB)).data).toEqual([]);
  expect((await member.from("org_tasks").select("id").eq("id",taskA)).data).toEqual([]);
  expect((await owner.rpc("p2_member_directory", { p_org: orgB })).error?.code).toBe("42501");
});
test("cross-organisation insert, update, delete and execution cannot affect B", async () => {
  expect((await owner.from("org_tasks").insert({ organization_id:orgB,user_id:ownerId,title:"Forged" })).error?.code).toBe("42501");
  expect((await owner.from("org_businesses").update({ name:"Forged" }).eq("id",businessB).select("id")).data).toEqual([]);
  expect((await owner.from("org_businesses").delete().eq("id",businessB).select("id")).data).toEqual([]);
  for (const name of ["p2_reserve_agent","p2_claim_brief","p2_save_opportunities"]) {
    const args = name === "p2_reserve_agent" ? { p_user:ownerId,p_business:businessB,p_agent:"scout" } : name === "p2_claim_brief" ? { p_user:ownerId,p_business:businessB,p_date:day } : { p_user:ownerId,p_business:businessB,p_items:[] };
    expect((await owner.rpc(name,args)).error?.code).toBe("42501");
  }
  expect((await member.from("org_businesses").select("name").eq("id",businessB).single()).data.name).toBe("P2 B Private Business");
});
test("forged creator identity and mismatched business relationships fail", async () => {
  expect((await owner.rpc("p2_reserve_agent", { p_user:memberId,p_business:businessA,p_agent:"scout" })).error?.code).toBe("42501");
  expect((await owner.from("org_tasks").insert({ organization_id:orgA,business_id:businessB,user_id:ownerId,title:"Bad relationship" })).error?.code).toBe("23503");
  expect((await owner.from("org_tasks").update({ organization_id:orgB }).eq("id",taskA)).error?.code).toBe("42501");
});
test("retired tables and RPCs cannot bypass organisation access", async () => {
  for (const table of ["businesses","briefs","tasks","opportunities","mentions","agent_settings","agent_logs","monitor_keywords"]) expect((await owner.from(table).select("*").limit(1)).error?.code).toBe("42501");
  expect((await owner.rpc("p1_reserve_agent", { p_user:ownerId,p_business:businessA,p_agent:"scout" })).error?.code).toBe("42501");
});
test("only authorised admins create invitations and verified matching email accepts once", async () => {
  expect((await member.rpc("p2_invite", { p_org:orgA,p_email:memberSession.email,p_role:"viewer" })).error?.code).toBe("42501");
  invitation = await rpc(owner,"p2_invite", { p_org:orgA,p_email:memberSession.email,p_role:"viewer" });
  expect((await owner.rpc("p2_accept_invite", { p_token:invitation.token })).error).not.toBeNull();
  expect(await rpc(member,"p2_accept_invite", { p_token:invitation.token })).toBe(orgA);
  expect((await member.rpc("p2_accept_invite", { p_token:invitation.token })).error).not.toBeNull();
});
test("viewer reads organisation data but cannot create, edit, delete or execute", async () => {
  expect((await member.from("org_tasks").select("id").eq("id",taskA)).data).toHaveLength(1);
  expect((await member.from("org_tasks").insert({ organization_id:orgA,user_id:memberId,title:"Viewer task" })).error?.code).toBe("42501");
  expect((await member.from("org_tasks").update({ title:"Viewer edit" }).eq("id",taskA).select("id")).data).toEqual([]);
  expect((await member.from("org_tasks").delete().eq("id",taskA).select("id")).data).toEqual([]);
  expect((await member.rpc("p2_reserve_agent", { p_user:memberId,p_business:businessA,p_agent:"social" })).error?.code).toBe("42501");
});
test("members manage only their own manual tasks and cannot manage businesses or settings", async () => {
  await change("member");
  const t = await member.from("org_tasks").insert({ organization_id:orgA,business_id:businessA,user_id:memberId,title:"Member own task" }).select("id").single();
  expect(t.error).toBeNull();
  expect((await member.from("org_tasks").update({ status:"done" }).eq("id",t.data.id).select("id")).data).toHaveLength(1);
  expect((await member.from("org_tasks").update({ title:"Other creator" }).eq("id",taskA).select("id")).data).toEqual([]);
  expect((await member.from("org_businesses").insert({ organization_id:orgA,user_id:memberId,name:"Denied" })).error?.code).toBe("42501");
  expect((await member.from("org_agent_settings").insert({ organization_id:orgA,user_id:memberId,agent:"ceo" })).error?.code).toBe("42501");
});
test("managers operate businesses and agents but cannot manage organisation settings or memberships", async () => {
  await change("manager");
  expect((await member.from("org_tasks").update({ status:"blocked" }).eq("id",taskA).select("id")).data).toHaveLength(1);
  expect((await member.rpc("p2_reserve_agent", { p_user:memberId,p_business:businessA,p_agent:"social" })).data.allowed).toBe(true);
  expect((await member.rpc("p2_invite", { p_org:orgA,p_email:memberSession.email,p_role:"viewer" })).error?.code).toBe("42501");
  expect((await member.rpc("p2_admin_execution", { p_business:businessA,p_agent:"social",p_seconds:60,p_reset:false,p_reason:"Manager denied" })).error?.code).toBe("42501");
});
test("admins manage settings and lower roles but cannot grant owners/admins or change owners", async () => {
  await change("admin");
  expect((await member.from("org_agent_settings").insert({ organization_id:orgA,user_id:memberId,agent:"finance",enabled:false })).error).toBeNull();
  expect((await member.rpc("p2_change_membership", { p_org:orgA,p_user:memberId,p_role:"owner",p_status:"active" })).error?.code).toBe("42501");
  expect((await member.rpc("p2_change_membership", { p_org:orgA,p_user:ownerId,p_role:"member",p_status:"active" })).error?.code).toBe("42501");
  expect((await member.rpc("p2_invite", { p_org:orgA,p_email:"role-test@example.org",p_role:"admin" })).error?.code).toBe("42501");
});
test("owner alone grants admin/owner and concurrent last-owner removal is rejected", async () => {
  const attempts = await Promise.all(["member","viewer"].map(p_role => owner.rpc("p2_change_membership", { p_org:orgA,p_user:ownerId,p_role,p_status:"active" })));
  expect(attempts.every(r => r.error)).toBe(true);
  expect((await owner.from("organization_memberships").select("role").eq("organization_id",orgA).eq("user_id",ownerId).single()).data.role).toBe("owner");
  await change("owner");
  expect((await owner.from("organization_memberships").select("role").eq("organization_id",orgA).eq("user_id",memberId).single()).data.role).toBe("owner");
  await change("manager");
});
test("direct membership writes cannot escalate a member's role", async () => {
  const attempted = await member.from("organization_memberships").update({role:"owner"}).eq("organization_id",orgA).eq("user_id",memberId).select("role");
  expect(attempted.data).toEqual([]);
  expect((await member.from("organization_memberships").select("role").eq("organization_id",orgA).eq("user_id",memberId).single()).data.role).toBe("manager");
  expect((await member.from("organization_memberships").insert({ organization_id:orgA,user_id:randomUUID(),role:"owner" })).error?.code).toBe("42501");
});
test("scoped cooldown override changes A only and resets only the selected agent", async () => {
  await rpc(owner,"p2_admin_execution", { p_business:businessA,p_agent:"scout",p_seconds:60,p_reset:false,p_reason:"P2 scoped policy check" });
  const a = await rpc(owner,"p2_reserve_agent", { p_user:ownerId,p_business:businessA,p_agent:"scout" });
  const b = await rpc(member,"p2_reserve_agent", { p_user:memberId,p_business:businessB,p_agent:"scout" });
  expect((Date.parse(a.nextAllowedAt)-Date.parse(a.lastStartedAt))/1000).toBe(60);
  expect((Date.parse(b.nextAllowedAt)-Date.parse(b.lastStartedAt))/1000).toBe(900);
  await rpc(owner,"p2_admin_execution", { p_business:businessA,p_agent:"scout",p_seconds:null,p_reset:true,p_reason:"P2 selected-agent reset" });
  expect((await rpc(owner,"p2_reserve_agent", { p_user:ownerId,p_business:businessA,p_agent:"social" })).allowed).toBe(false);
});
test("two businesses can persist same-date briefs and members share a business claim", async () => {
  const c = await rpc(owner,"p2_claim_brief", { p_user:ownerId,p_business:businessA,p_date:day });
  expect((await rpc(member,"p2_claim_brief", { p_user:memberId,p_business:businessA,p_date:day })).status).toBe("in_progress");
  const c2 = await rpc(owner,"p2_claim_brief", { p_user:ownerId,p_business:businessA2,p_date:day });
  expect(c2.status).toBe("claimed");
  const ids = await Promise.all([[businessA,c],[businessA2,c2]].map(([p_business,claim]) => rpc(owner,"p2_commit_brief", { p_user:ownerId,p_business,p_date:day,p_token:claim.token,p_output:output })));
  expect(new Set(ids).size).toBe(2);
  expect((await owner.from("org_briefs").select("id").eq("organization_id",orgA).eq("brief_date",day)).data).toHaveLength(2);
});
test("removed and suspended memberships lose read and execution access", async () => {
  await change("manager","suspended");
  expect((await member.from("org_tasks").select("id").eq("organization_id",orgA)).data).toEqual([]);
  expect((await member.rpc("p2_reserve_agent", { p_user:memberId,p_business:businessA,p_agent:"content" })).error?.code).toBe("42501");
  await change("manager","removed");
  expect((await member.from("org_tasks").select("id").eq("organization_id",orgA)).data).toEqual([]);
});
test("authorised teammate regeneration preserves the creator and reuses the business brief", async () => {
  await change("manager");
  const { data: existing } = await owner.from("org_briefs").select("id,user_id").eq("business_id",businessA).eq("brief_date",day).single();
  const claim = await rpc(member,"p2_claim_brief", { p_user:memberId,p_business:businessA,p_date:day,p_regenerate:true });
  expect(await rpc(member,"p2_commit_brief", { p_user:memberId,p_business:businessA,p_date:day,p_token:claim.token,p_output:output })).toBe(existing.id);
  const { data: after } = await member.from("org_briefs").select("user_id").eq("id",existing.id).single();
  expect(after.user_id).toBe(ownerId);
});
test("a task cannot link a brief from another business in the same organisation", async () => {
  const { data: brief } = await owner.from("org_briefs").select("id").eq("business_id",businessA).eq("brief_date",day).single();
  expect((await owner.from("org_tasks").insert({ organization_id:orgA,business_id:businessA2,brief_id:brief.id,user_id:ownerId,title:"Mismatched task" })).error?.code).toBe("23503");
});
test("pausing Nova blocks social output persistence but still permits reviewing existing mentions", async () => {
  const { error: initialError } = await owner.from("org_mentions").insert({ organization_id:orgA,business_id:businessA,user_id:ownerId,platform:"web",external_url:`https://example.org/p2-${randomUUID()}`,snippet:"Persistence guard fixture" }).select("id").single();
  expect(initialError).toBeNull();
  expect((await owner.from("org_agent_settings").insert({ organization_id:orgA,user_id:ownerId,agent:"social",enabled:false })).error).toBeNull();
  expect((await owner.from("org_mentions").insert({ organization_id:orgA,business_id:businessA,user_id:ownerId,platform:"web",external_url:`https://example.org/p2-${randomUUID()}`,snippet:"Must not save" })).error).not.toBeNull();
  expect((await owner.from("org_mentions").update({ status:"dismissed" }).eq("organization_id",orgA).select("id")).data).toHaveLength(1);
});
test("revocation during a brief run rejects persistence despite a valid lease token", async () => {
  await change("manager");
  const p_date = `${Number(day.slice(0,4))+1}-01-01`;
  const c = await rpc(member,"p2_claim_brief", { p_user:memberId,p_business:businessA,p_date });
  await change("manager","removed");
  expect((await member.rpc("p2_commit_brief", { p_user:memberId,p_business:businessA,p_date,p_token:c.token,p_output:output })).error?.code).toBe("42501");
  expect((await owner.from("org_briefs").select("id").eq("business_id",businessA).eq("brief_date",p_date)).data).toEqual([]);
  await rpc(owner,"p2_release_brief", { p_user:ownerId,p_business:businessA,p_date,p_token:c.token });
});
test("revoked or invented invitation links fail", async () => {
  const i = await rpc(owner,"p2_invite", { p_org:orgA,p_email:memberSession.email,p_role:"viewer" });
  await rpc(owner,"p2_revoke_invite", { p_org:orgA,p_id:i.id });
  expect((await member.rpc("p2_accept_invite", { p_token:i.token })).error).not.toBeNull();
  expect((await member.rpc("p2_accept_invite", { p_token:randomUUID()+randomUUID() })).error).not.toBeNull();
  await change("manager");
});