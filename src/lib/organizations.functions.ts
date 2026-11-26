import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { tenantInput, organizationRoles, canAdminister, canOperate } from "./organization-context";

export const getOrganizationContext = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const c = context.supabase;
  const [memberships, organizations, preferences, businesses] = await Promise.all([
    c.from("organization_memberships").select("*").eq("user_id", context.userId).eq("status", "active"),
    c.from("organizations").select("*").eq("status", "active").order("created_at"),
    c.from("organization_preferences").select("*").eq("user_id", context.userId).maybeSingle(),
    c.from("org_businesses").select("*").order("created_at"),
  ]);
  if (memberships.error || organizations.error || preferences.error || businesses.error) throw new Error("Organisation context could not be read.");
  const available = (organizations.data ?? []).flatMap(o => { const m = memberships.data?.find(m => m.organization_id === o.id); return m ? [{ ...o, role: z.enum(organizationRoles).parse(m.role) }] : []; });
  const active = available.find(o => o.id === preferences.data?.organization_id) ?? available[0] ?? null;
  const orgBusinesses = (businesses.data ?? []).filter(b => b.organization_id === active?.id);
  // No "newest business" fallback: use the saved active choice, or the only active business; otherwise the user picks.
  const activeBusinesses = orgBusinesses.filter(b => !b.archived_at);
  const business = activeBusinesses.find(b => b.id === preferences.data?.business_id) ?? (activeBusinesses.length === 1 ? activeBusinesses[0] ?? null : null);
  return { userId: context.userId, organizations: available, businesses: businesses.data ?? [], active, business };
});

export const selectOrganization = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(tenantInput).handler(async ({ context, data }) => {
  const { requireOrganization } = await import("./organizations.server");
  await requireOrganization(context.supabase, context.userId, data);
  const { error } = await context.supabase.from("organization_preferences").upsert({ user_id: context.userId, organization_id: data.organizationId, business_id: data.businessId, updated_at: new Date().toISOString() });
  if (error) throw new Error("Organisation selection could not be saved.");
  return { success: true };
});

export const getOrganizationData = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator(tenantInput).handler(async ({ context, data }) => {
  const { requireOrganization } = await import("./organizations.server");
  const scope = await requireOrganization(context.supabase, context.userId, data);
  const c = context.supabase;
  const bid = data.businessId ?? "00000000-0000-0000-0000-000000000000";
  const [briefs, tasks, opportunities, logs, settings, keywords, mentions, knowledge] = await Promise.all([
    c.from("org_briefs").select("*").lte("brief_date", (await import("./reliability")).businessClock(scope.organization.timezone,new Date()).date).eq("organization_id", data.organizationId).eq("business_id", data.businessId ?? "00000000-0000-0000-0000-000000000000").order("brief_date", { ascending: false }).limit(1),
    c.from("org_tasks").select("*").eq("organization_id", data.organizationId).eq("business_id", data.businessId ?? "00000000-0000-0000-0000-000000000000").order("priority"),
    c.from("org_opportunities").select("*").eq("organization_id", data.organizationId).eq("business_id", data.businessId ?? "00000000-0000-0000-0000-000000000000").eq("identity_active", true).order("score", { ascending: false }).limit(50),
    c.from("org_agent_logs").select("*").eq("organization_id", data.organizationId).eq("business_id", data.businessId ?? "00000000-0000-0000-0000-000000000000").order("created_at", { ascending: false }).limit(100),
    c.from("org_agent_settings").select("*").eq("organization_id", data.organizationId).or(`business_id.is.null,business_id.eq.${bid}`),
    c.from("org_monitor_keywords").select("*").eq("organization_id", data.organizationId).eq("business_id", bid).order("created_at"),
    c.from("org_mentions").select("*").eq("organization_id", data.organizationId).eq("business_id", data.businessId ?? "00000000-0000-0000-0000-000000000000").order("score", { ascending: false }).limit(200),
    c.from("org_business_knowledge").select("*").eq("organization_id", data.organizationId).eq("business_id", bid).order("created_at"),
  ]);
  if ([briefs, tasks, opportunities, logs, settings, keywords, mentions, knowledge].some(r => r.error)) throw new Error("Organisation records could not be read.");
  return { business: scope.business, organization: scope.organization, brief: briefs.data?.[0] ?? null, tasks: tasks.data ?? [], opportunities: opportunities.data ?? [], logs: logs.data ?? [], settings: settings.data ?? [], keywords: keywords.data ?? [], mentions: mentions.data ?? [], knowledge: knowledge.data ?? [] };
});

const recordSchema = tenantInput.extend({ table: z.enum(["businesses", "tasks", "agent_settings", "monitor_keywords", "mentions", "opportunities", "business_knowledge"]), action: z.enum(["save", "delete"]), id: z.string().uuid().optional(), payload: z.record(z.unknown()).default({}) });
export const mutateOrganizationRecord = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(recordSchema).handler(async ({ context, data }) => {
  const { requireOrganization } = await import("./organizations.server");
  const capability = ["agent_settings", "monitor_keywords"].includes(data.table) ? "admin" : ["businesses", "business_knowledge"].includes(data.table) || data.action === "delete" ? "operate" : "review";
  if (data.table !== "businesses" && !data.businessId) throw new Error("Select a business first.");
  const scope = await requireOrganization(context.supabase, context.userId, data, capability);
  const c = context.supabase;
  const rowSchema = {
    businesses: z.object({ name: z.string().trim().min(2).max(120), sector: z.string().max(200).nullable().optional(), stage: z.string().max(100).nullable().optional(), goals: z.array(z.string().max(200)).max(30).optional(), channels: z.array(z.string().max(200)).max(30).optional(), constraints: z.string().max(20000).nullable().optional(), voice_notes: z.string().max(20000).nullable().optional(), country: z.string().max(100).nullable().optional(), location: z.string().max(200).nullable().optional(), operating_model: z.string().max(200).nullable().optional(), revenue_range: z.string().max(100).nullable().optional(), employee_range: z.string().max(100).nullable().optional(), challenges: z.string().max(20000).nullable().optional(), products_services: z.string().max(20000).nullable().optional(), target_customers: z.string().max(20000).nullable().optional(), competitors: z.string().max(20000).nullable().optional(), marketing_strategy: z.string().max(20000).nullable().optional(), operating_procedures: z.string().max(20000).nullable().optional(), notification_preference: z.enum(["email","in_app","none"]).optional(), archived: z.boolean().optional() }),
    business_knowledge: z.object({ kind: z.enum(["note","link","document"]), title: z.string().trim().min(1).max(200), content: z.string().max(20000).nullable().optional(), url: z.string().url().refine(u => u.startsWith("https://"), "Use an https link").nullable().optional() }),
    tasks: z.object({ title: z.string().trim().min(1).max(500).optional(), detail: z.string().max(20000).nullable().optional(), agent: z.enum(["ceo","scout","research","social","sales","content","finance","operations"]).optional(), priority: z.number().int().min(1).max(5).optional(), status: z.enum(["pending","in_progress","blocked","done","archived"]).optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }),
    agent_settings: z.object({ agent: z.enum(["ceo","scout","research","social","sales","content","finance","operations"]), enabled: z.boolean(), custom_prompt: z.string().max(20000).nullable(), scope: z.enum(["organization","business"]).default("organization") }),
    monitor_keywords: z.object({ keyword: z.string().trim().min(1).max(200), kind: z.enum(["brand","competitor","product","topic"]) }),
    mentions: z.object({ status: z.enum(["new","replied","dismissed","snoozed"]) }),
    opportunities: z.object({ status: z.enum(["new","reviewed","accepted","dismissed"]) }),
  };
  const table = `org_${data.table}` as "org_businesses" | "org_tasks" | "org_agent_settings" | "org_monitor_keywords" | "org_mentions" | "org_opportunities" | "org_business_knowledge";
  const toRow = (p: Record<string, unknown>) => { if (data.table !== "businesses" || !("archived" in p)) return p; const { archived, ...rest } = p; return { ...rest, archived_at: archived ? new Date().toISOString() : null }; };
  if (data.id) {
    let lookup = c.from(table).select("*").eq("id", data.id).eq("organization_id", data.organizationId);
    const { data: existing, error } = await lookup.maybeSingle();
    if (error || !existing || ("business_id" in existing && existing.business_id && existing.business_id !== data.businessId)) throw new Error("Record access is unavailable.");
    if (data.table === "businesses" && data.id !== data.businessId && !canOperate(scope.membership.role)) throw new Error("Business selection does not match.");
    if (data.table === "businesses" && "archived_at" in existing && existing.archived_at && !("archived" in data.payload)) throw new Error("Restore this business before editing it.");
    const result = data.action === "delete" ? await c.from(table).delete().eq("id", data.id).eq("organization_id", data.organizationId).select("id") : await c.from(table).update(toRow(rowSchema[data.table].parse(data.payload)) as never).eq("id", data.id).eq("organization_id", data.organizationId).select("id");
    if (result.error || result.data?.length !== 1) throw new Error("Your role does not permit this change, or the record is unavailable.");
    return { id: data.id };
  }
  if (data.action === "delete") throw new Error("Record required.");
  const payload = rowSchema[data.table].parse(data.payload);
  if (data.table === "tasks" && !("title" in payload && payload.title)) throw new Error("Task title required.");
  if (["mentions","opportunities"].includes(data.table)) throw new Error("Select an existing record.");
  if (data.table === "agent_settings") {
    const { scope: level, ...p } = rowSchema.agent_settings.parse(data.payload);
    const scopedBusiness = level === "business" ? data.businessId : null;
    let oldQuery = c.from("org_agent_settings").select("id").eq("organization_id", data.organizationId).eq("agent", p.agent);
    oldQuery = scopedBusiness ? oldQuery.eq("business_id", scopedBusiness) : oldQuery.is("business_id", null);
    const { data: old, error: oldError } = await oldQuery.maybeSingle();
    if (oldError) throw new Error("Agent settings unavailable.");
    const result = old ? await c.from("org_agent_settings").update(p).eq("id", old.id).select("id").single() : await c.from("org_agent_settings").insert({ ...p, business_id: scopedBusiness, user_id: context.userId, organization_id: data.organizationId }).select("id").single();
    if (result.error) throw new Error("Agent settings could not be saved.");
    return { id: result.data.id };
  }
  const { data: row, error } = await c.from(table).insert({ ...toRow(payload), user_id: context.userId, organization_id: data.organizationId, ...(data.table !== "businesses" ? { business_id: data.businessId } : {}) } as never).select("id").single();
  if (error || !row) throw new Error("Record could not be created.");
  return { id: row.id };
});

export const getOrganizationMembers = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator(tenantInput).handler(async ({ context, data }) => {
  const { requireOrganization } = await import("./organizations.server");
  const scope = await requireOrganization(context.supabase, context.userId, data);
  const members = await context.supabase.rpc("p2_member_directory", { p_org: data.organizationId });
  const invitations = canAdminister(scope.membership.role) ? await context.supabase.from("organization_invitations").select("id,email,role,status,expires_at").eq("organization_id", data.organizationId).order("created_at", { ascending: false }) : { data: [], error: null };
  if (members.error || invitations.error) throw new Error("Members could not be read.");
  return { members: members.data ?? [], invitations: invitations.data ?? [] };
});

export const createOrganization = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ name: z.string().trim().min(2).max(120), timezone: z.string().default("UTC") })).handler(async ({ context, data }) => {
  const { data: id, error } = await context.supabase.rpc("p2_create_organization", { p_name: data.name, p_timezone: data.timezone });
  if (error) throw new Error("Organisation could not be created.");
  return { id };
});
export const updateOrganization = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(tenantInput.extend({ profile: z.object({ name: z.string().trim().min(2).max(120), timezone: z.string(), wake_hour: z.number().int().min(0).max(23), logo_url: z.string().refine(s => !s || /^https:\/\//.test(s)), industry: z.string().max(200), country: z.string().max(100) }) })).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc("p2_update_organization", { p_org: data.organizationId, p_data: data.profile });
  if (error) throw new Error("Organisation profile could not be saved.");
  return { success: true };
});
export const changeMembership = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(tenantInput.extend({ userId: z.string().uuid(), role: z.enum(organizationRoles), status: z.enum(["active","suspended","removed"]) })).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc("p2_change_membership", { p_org: data.organizationId, p_user: data.userId, p_role: data.role, p_status: data.status });
  if (error) throw new Error("Membership could not be changed. Check your role and keep at least one active owner.");
  return { success: true };
});
export const inviteMember = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(tenantInput.extend({ email: z.string().email(), role: z.enum(["admin","manager","member","viewer"]) })).handler(async ({ context, data }) => {
  const { data: invitation, error } = await context.supabase.rpc("p2_invite", { p_org: data.organizationId, p_email: data.email, p_role: data.role });
  if (error) throw new Error("Invitation could not be created.");
  return z.object({ id: z.string().uuid(), token: z.string() }).parse(invitation);
});
export const revokeInvitation = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(tenantInput.extend({ id: z.string().uuid() })).handler(async ({ context, data }) => {
  const { error } = await context.supabase.rpc("p2_revoke_invite", { p_org: data.organizationId, p_id: data.id });
  if (error) throw new Error("Invitation could not be revoked.");
  return { success: true };
});
export const acceptInvitation = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(z.object({ token: z.string().length(72) })).handler(async ({ context, data }) => {
  const { data: id, error } = await context.supabase.rpc("p2_accept_invite", { p_token: data.token });
  if (error) throw new Error("Invitation is expired, unavailable, or does not match your verified email.");
  return { id };
});