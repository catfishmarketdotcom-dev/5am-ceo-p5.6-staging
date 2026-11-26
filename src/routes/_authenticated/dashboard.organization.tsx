import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, Save, Building2, Users, Copy, UserMinus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pageMeta } from "@/lib/page-meta";
import { organizationContextQuery } from "@/lib/queries";
import { canAdminister, canOperate, setTenant, organizationRoles } from "@/lib/organization-context";
import { createOrganization, selectOrganization, updateOrganization, getOrganizationMembers, changeMembership, inviteMember, revokeInvitation } from "@/lib/organizations.functions";
import { saveOrganizationRecord } from "@/lib/organization-records";

export const Route = createFileRoute("/_authenticated/dashboard/organization")({
  head: () => pageMeta("Organisation — 5AM CEO", "Manage your organisation, businesses and member access."),
  loader: ({ context }) => context.queryClient.ensureQueryData(organizationContextQuery()),
  component: OrganizationPage,
});

const inputClass = "mt-2 w-full rounded-sm border border-border bg-background px-3 py-2 text-sm";
function OrganizationPage() {
  const { data: state } = useSuspenseQuery(organizationContextQuery());
  const [newName, setNewName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [sector, setSector] = useState("");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const router = useRouter();
  const active = state.active;
  async function refresh() { await qc.cancelQueries(); qc.clear(); await router.invalidate(); }
  async function create() {
    setBusy(true);
    try {
      const { id } = await createOrganization({ data: { name: newName, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
      await selectOrganization({ data: { organizationId: id, businessId: null } });
      setTenant({ organizationId: id, businessId: null }, state.userId, "owner");
      setNewName(""); await refresh(); toast.success("Organisation created");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Create failed"); } finally { setBusy(false); }
  }
  async function addBusiness() {
    if (!active) return;
    setBusy(true);
    try {
      const { id } = await saveOrganizationRecord("businesses", { name: businessName, sector });
      await selectOrganization({ data: { organizationId: active.id, businessId: id } });
      setBusinessName(""); setSector(""); await refresh(); toast.success("Business created");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Create failed"); } finally { setBusy(false); }
  }
  return <div className="mx-auto max-w-4xl space-y-10">
    <header className="border-b border-border pb-6"><p className="text-xs uppercase tracking-wider text-gold">Organisation workspace</p><h1 className="mt-2 font-display text-4xl">{active?.name ?? "Your organisations"}</h1>{active && <p className="mt-2 text-sm text-muted-foreground">{active.role} · {state.businesses.filter(b => b.organization_id === active.id).length} businesses</p>}</header>
    {active && <><OrganizationProfile key={active.id} organization={active} businessId={state.business?.id ?? null} onSaved={refresh} /><Members key={active.id} organizationId={active.id} businessId={state.business?.id ?? null} role={active.role} ownUserId={state.userId} /></>}
    {active && <Businesses state={state} onChanged={refresh} />}
    {active && canOperate(active.role) && <section className="space-y-4 border-t border-border pt-6"><h2 className="flex items-center gap-2 font-display text-2xl"><Building2 className="h-5 w-5 text-gold" />Add business</h2><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm">Business name<input aria-label="New business name" className={inputClass} value={businessName} onChange={e => setBusinessName(e.target.value)} /></label><label className="text-sm">Sector<input aria-label="New business sector" className={inputClass} value={sector} onChange={e => setSector(e.target.value)} /></label></div><Button disabled={busy || businessName.trim().length < 2 || !sector.trim()} onClick={addBusiness}><Plus />Add business</Button></section>}
    <section className="space-y-4 border-t border-border pt-6"><h2 className="font-display text-2xl">Create organisation</h2><label className="block max-w-md text-sm">Organisation name<input aria-label="New organisation name" className={inputClass} value={newName} onChange={e => setNewName(e.target.value)} /></label><Button disabled={busy || newName.trim().length < 2} onClick={create}><Plus />Create organisation</Button></section>
  </div>;
}

function Businesses({ state, onChanged }: { state: State; onChanged: () => Promise<void> }) {
  const active = state.active!;
  const list = state.businesses.filter(b => b.organization_id === active.id);
  const [busy, setBusy] = useState<string | null>(null);
  async function open(id: string) {
    setBusy(id);
    try { await selectOrganization({ data: { organizationId: active.id, businessId: id } }); setTenant({ organizationId: active.id, businessId: id }, state.userId, active.role); await onChanged(); toast.success("Business opened"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not open"); } finally { setBusy(null); }
  }
  async function setArchived(id: string, archived: boolean) {
    setBusy(id);
    try {
      await saveOrganizationRecord("businesses", { archived }, id);
      if (archived && state.business?.id === id) { await selectOrganization({ data: { organizationId: active.id, businessId: null } }); setTenant({ organizationId: active.id, businessId: null }, state.userId, active.role); }
      await onChanged(); toast.success(archived ? "Business archived — history kept" : "Business restored");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Change failed"); } finally { setBusy(null); }
  }
  return <section className="space-y-4 border-t border-border pt-6"><h2 className="flex items-center gap-2 font-display text-2xl"><Building2 className="h-5 w-5 text-gold" />Businesses</h2>
    {!state.business && <p role="status" className="text-sm text-gold">Choose which business to open.</p>}
    <ul className="divide-y divide-border/50">{list.map(b => <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-medium">{b.name}{state.business?.id === b.id && <span className="ml-2 text-xs text-gold">active</span>}{b.archived_at && <span className="ml-2 text-xs text-muted-foreground">archived</span>}</p><p className="text-xs text-muted-foreground">{b.sector ?? "No industry set"}</p></div><div className="flex gap-2">
      {!b.archived_at && state.business?.id !== b.id && <Button size="sm" variant="outline" disabled={busy === b.id} onClick={() => open(b.id)}>Open</Button>}
      {canOperate(active.role) && <Button size="sm" variant="ghost" disabled={busy === b.id} onClick={() => setArchived(b.id, !b.archived_at)}>{b.archived_at ? "Restore" : "Archive"}</Button>}
    </div></li>)}</ul>
  </section>;
}

type State = Awaited<ReturnType<typeof import("@/lib/organizations.functions").getOrganizationContext>>;
function OrganizationProfile({ organization: o, businessId, onSaved }: { organization: NonNullable<State["active"]>; businessId: string | null; onSaved: () => Promise<void> }) {
  const [profile, setProfile] = useState({ name: o.name, industry: o.industry ?? "", country: o.country ?? "", timezone: o.timezone, wake_hour: o.wake_hour, logo_url: o.logo_url ?? "" });
  const [busy, setBusy] = useState(false);
  const editable = canAdminister(o.role);
  async function save() { setBusy(true); try { await updateOrganization({ data: { organizationId: o.id, businessId, profile } }); await onSaved(); toast.success("Organisation saved"); } catch (e) { toast.error(e instanceof Error ? e.message : "Save failed"); } finally { setBusy(false); } }
  return <section className="space-y-4"><h2 className="font-display text-2xl">Organisation profile</h2><div className="grid gap-4 sm:grid-cols-2">{(["name","industry","country","timezone","logo_url"] as const).map(key => <label key={key} className="text-sm">{({ name: "Name", industry: "Industry", country: "Country", timezone: "Timezone", logo_url: "Logo URL" })[key]}<input aria-label={`Organisation ${key}`} disabled={!editable} className={inputClass} value={profile[key]} onChange={e => setProfile(p => ({ ...p, [key]: e.target.value }))} /></label>)}<label className="text-sm">Wake hour<input aria-label="Organisation wake hour" type="number" min={0} max={23} disabled={!editable} className={inputClass} value={profile.wake_hour} onChange={e => setProfile(p => ({ ...p, wake_hour: Number(e.target.value) }))} /></label></div>{editable && <Button disabled={busy} onClick={save}><Save />Save organisation</Button>}</section>;
}

function Members({ organizationId, businessId, role, ownUserId }: { organizationId: string; businessId: string | null; role: string; ownUserId: string }) {
  const scope = { organizationId, businessId };
  const { data } = useSuspenseQuery({ queryKey: ["organization_members", organizationId], queryFn: () => getOrganizationMembers({ data: scope }) });
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "manager" | "member" | "viewer">("member");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const editable = canAdminister(role);
  async function run(work: () => Promise<unknown>) { setBusy(true); try { await work(); await qc.invalidateQueries({ queryKey: ["organization_members", organizationId] }); } catch (e) { toast.error(e instanceof Error ? e.message : "Change failed"); } finally { setBusy(false); } }
  return <section className="space-y-4 border-t border-border pt-6"><h2 className="flex items-center gap-2 font-display text-2xl"><Users className="h-5 w-5 text-gold" />Members</h2><ul className="divide-y divide-border">{data.members.map(m => <li key={m.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="text-sm">{m.user_id === ownUserId ? "You" : m.full_name}</p><p className="text-xs text-muted-foreground">{m.status}</p></div>{editable && (role === "owner" || !["owner","admin"].includes(m.role)) ? <><Select value={m.role} disabled={busy} onValueChange={value => run(() => changeMembership({ data: { ...scope, userId: m.user_id, role: value as typeof organizationRoles[number], status: "active" } }))}><SelectTrigger aria-label={`Role for ${m.user_id}`} className="w-32"><SelectValue /></SelectTrigger><SelectContent>{organizationRoles.filter(r => role === "owner" || !["owner","admin"].includes(r)).map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select><Button title="Remove member" aria-label={`Remove member ${m.user_id}`} variant="ghost" size="icon" disabled={busy || m.status === "removed"} onClick={() => { if (confirm("Remove this member's organisation access?")) run(() => changeMembership({ data: { ...scope, userId: m.user_id, role: m.role as typeof organizationRoles[number], status: "removed" } })); }}><UserMinus /></Button></> : <span className="text-sm text-muted-foreground">{m.role}</span>}</li>)}</ul>
    {editable && <><div className="flex flex-wrap items-end gap-3"><label className="min-w-0 flex-1 text-sm">Invite email<input aria-label="Invite email" type="email" className={inputClass} value={email} onChange={e => setEmail(e.target.value)} /></label><Select value={inviteRole} onValueChange={value => setInviteRole(value as typeof inviteRole)}><SelectTrigger aria-label="Invitation role" className="w-32"><SelectValue /></SelectTrigger><SelectContent>{(["admin","manager","member","viewer"] as const).filter(r => role === "owner" || r !== "admin").map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent></Select><Button disabled={busy || !email.includes("@")} onClick={() => run(async () => { const invitation = await inviteMember({ data: { ...scope, email, role: inviteRole } }); setLink(`${window.location.origin}/organization-invite?token=${encodeURIComponent(invitation.token)}`); toast.success("Invitation link ready"); })}><Plus />Create invite</Button></div>{link && <div className="flex min-w-0 gap-2"><input aria-label="Invitation link" readOnly value={link} className="min-w-0 flex-1 rounded-sm border border-border bg-background px-3 text-sm" /><Button aria-label="Copy invitation link" title="Copy invitation link" variant="outline" size="icon" onClick={async () => { try { await navigator.clipboard.writeText(link); toast.success("Copied"); } catch { toast.error("Copy unavailable; select the link instead."); } }}><Copy /></Button></div>}<ul className="divide-y divide-border">{data.invitations.map(i => <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 text-sm"><span className="min-w-0 flex-1 break-all">{i.email}</span><span className="text-muted-foreground">{i.role} · {i.status} · {new Date(i.expires_at).toLocaleDateString()}</span>{i.status === "pending" && <Button title="Revoke invitation" aria-label="Revoke invitation" variant="ghost" size="icon" disabled={busy} onClick={() => run(() => revokeInvitation({ data: { ...scope, id: i.id } }))}><X /></Button>}</li>)}</ul></>}
  </section>;
}