import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { pageMeta } from "@/lib/page-meta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAutomationOverview, testN8n, upsertWorkflow, setWorkflowEnabled, testWorkflow, dispatchNow, requeueDelivery, issueCredential, revokeCredential } from "@/lib/n8n.functions";
import { serviceScopes } from "@/lib/n8n";
import { currentTenant } from "@/lib/organization-context";
import { AutomationRecovery } from '@/components/automation-recovery';

export const Route = createFileRoute("/_authenticated/dashboard/automation")({
  head: () => pageMeta("Automation — 5AM CEO", "Platform administration for central n8n workflows, deliveries and service credentials."),
  component: Automation,
});

const tone = (s: string | null) => s === "succeeded" || s === "delivered" || s === "passed" ? "default" : s === "dead" || s === "failed" ? "destructive" : "secondary";
const when = (v: string | null) => (v ? new Date(v).toLocaleString() : "—");

function Automation() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["automation-overview"], queryFn: () => getAutomationOverview(), retry: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [cred, setCred] = useState({ name: "central-n8n", organization_id: "", business_id: "", days: 90, rate: 60, scopes: ["tasks:write", "workflow_results:write"] as string[] });
  const refresh = () => qc.invalidateQueries({ queryKey: ["automation-overview"] });
  async function act(key: string, fn: () => Promise<unknown>, ok?: (r: unknown) => string) {
    setBusy(key);
    try { const r = await fn(); toast.success(ok ? ok(r) : "Done"); await refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Action failed"); }
    finally { setBusy(null); }
  }
  if (q.isLoading) return <p className="p-8 text-sm text-muted-foreground">Loading automation…</p>;
  if (q.error || !q.data) return <p className="p-8 text-sm text-destructive">Platform administrator access is required.</p>;
  const d = q.data;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const tenant = (() => { try { return currentTenant(); } catch { return null; } })();
  const orgName = (id: string) => d.organizations.find(o => o.id === id)?.name ?? id.slice(0, 8);
  const selectedOrg = d.organizations.find(o => o.id === cred.organization_id);

  return (
    <div className="space-y-6 p-6 md:p-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-gold">Platform · Super Admin</p>
          <h1 className="font-display text-3xl">Central automation</h1>
          <p className="text-sm text-muted-foreground">n8n connection: <Badge variant={d.config.connected ? "default" : "destructive"}>{d.config.connected ? "credentials present" : "not connected"}</Badge> · timeout {d.config.timeoutMs} ms · up to {d.config.maxAttempts} attempts with exponential backoff</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy !== null} onClick={() => act("conn", () => testN8n(), r => (r as { message: string }).message)}>Test connection</Button>
          <Button disabled={busy !== null} onClick={() => act("dispatch", () => dispatchNow({ data: { api_base: origin } }), r => { const s = r as { claimed: number; delivered: number; note?: string }; return s.note ?? `Claimed ${s.claimed}, delivered ${s.delivered}`; })}>Dispatch queue now</Button>
        </div>
      </header>

      <Tabs defaultValue="workflows">
        <TabsList className="h-auto flex-wrap justify-start"><TabsTrigger value="workflows">Workflows</TabsTrigger><TabsTrigger value="runs">Executions</TabsTrigger><TabsTrigger value="events">Events</TabsTrigger><TabsTrigger value="creds">Credentials</TabsTrigger><TabsTrigger value="audit">Inbound audit</TabsTrigger><TabsTrigger value="recovery">Recovery</TabsTrigger></TabsList>

        <TabsContent value="recovery">{tenant ? <AutomationRecovery key={`${tenant.organizationId}:${tenant.businessId}`} /> : <p className="text-sm text-muted-foreground">Select an organisation and business.</p>}</TabsContent>

        <TabsContent value="workflows" className="space-y-3">
          {d.catalog.map(c => {
            const w = d.workflows.find(x => x.workflow_key === c.workflow_key);
            const path = (w?.configuration as { webhook_path?: string } | null)?.webhook_path ?? "";
            return <WorkflowRow key={c.workflow_key} c={c} w={w} path={path} busy={busy} tenant={tenant}
              onSave={(p, id) => act(`save-${c.workflow_key}`, () => upsertWorkflow({ data: { workflow_key: c.workflow_key, workflow_name: c.workflow_name, description: c.description, n8n_workflow_id: id || null, event_type: c.event_type, agent_key: c.agent_key as never, webhook_path: p || null } }), () => "Workflow saved (disabled until tested)")}
              onTest={() => tenant?.businessId && act(`test-${c.workflow_key}`, () => testWorkflow({ data: { workflow_key: c.workflow_key, organization_id: tenant.organizationId, business_id: tenant.businessId!, api_base: origin } }), r => (r as { message: string }).message)}
              onToggle={(en) => act(`toggle-${c.workflow_key}`, () => setWorkflowEnabled({ data: { workflow_key: c.workflow_key, enabled: en } }))} />;
          })}
        </TabsContent>

        <TabsContent value="runs">
          <Table head={["Created", "Workflow", "Organisation", "Status", "Retries", "Next attempt", "n8n exec", "Error", ""]}>
            {d.executions.map(e => <tr key={e.id} className="border-t border-border">
              <td className="p-2">{when(e.created_at)}</td><td className="p-2 font-mono text-xs">{e.workflow_key}{e.is_test && " (test)"}</td><td className="p-2">{orgName(e.organization_id)}</td>
              <td className="p-2"><Badge variant={tone(e.status)}>{e.status}</Badge></td><td className="p-2">{e.retry_count}</td><td className="p-2">{["queued", "failed"].includes(e.status) ? when(e.next_attempt_at) : "—"}</td>
              <td className="p-2 font-mono text-xs">{e.n8n_execution_id ?? "—"}</td><td className="max-w-xs truncate p-2 text-xs text-muted-foreground" title={e.error_message ?? ""}>{e.error_message ?? ""}</td>
              <td className="p-2">{["dead", "failed"].includes(e.status) && e.event_id && <Button size="sm" variant="outline" onClick={() => act(`rq-${e.id}`, () => requeueDelivery({ data: { id: e.id } }))}>Requeue</Button>}</td>
            </tr>)}
          </Table>
        </TabsContent>

        <TabsContent value="events">
          <Table head={["Created", "Event", "Organisation", "Routed"]}>
            {d.events.map(e => <tr key={e.id} className="border-t border-border"><td className="p-2">{when(e.created_at)}</td><td className="p-2 font-mono text-xs">{e.event_type}</td><td className="p-2">{orgName(e.organization_id)}</td><td className="p-2">{e.routed ? "yes" : "no enabled workflow"}</td></tr>)}
          </Table>
        </TabsContent>

        <TabsContent value="creds" className="space-y-4">
          <div className="grid gap-3 rounded-sm border border-border p-4 md:grid-cols-3">
            <Input value={cred.name} onChange={e => setCred({ ...cred, name: e.target.value })} placeholder="Name" aria-label="Credential name" />
            <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" aria-label="Organisation" value={cred.organization_id} onChange={e => setCred({ ...cred, organization_id: e.target.value, business_id: "" })}>
              <option value="">Organisation…</option>{d.organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" aria-label="Business scope" value={cred.business_id} onChange={e => setCred({ ...cred, business_id: e.target.value })}>
              <option value="">All businesses in organisation</option>{(selectedOrg?.org_businesses ?? []).filter(b => !b.archived_at).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <label className="text-sm">Expires in (days)<Input type="number" min={1} max={365} value={cred.days} onChange={e => setCred({ ...cred, days: Number(e.target.value) })} /></label>
            <label className="text-sm">Requests / minute<Input type="number" min={1} max={1000} value={cred.rate} onChange={e => setCred({ ...cred, rate: Number(e.target.value) })} /></label>
            <div className="flex flex-wrap items-center gap-3 text-sm">{serviceScopes.map(s => <label key={s} className="flex items-center gap-1"><input type="checkbox" checked={cred.scopes.includes(s)} onChange={e => setCred({ ...cred, scopes: e.target.checked ? [...cred.scopes, s] : cred.scopes.filter(x => x !== s) })} />{s}</label>)}</div>
            <Button className="md:col-span-3" disabled={!cred.organization_id || !cred.scopes.length || busy !== null} onClick={() => act("issue", async () => { const r = await issueCredential({ data: { name: cred.name, organization_id: cred.organization_id, business_id: cred.business_id || null, scopes: cred.scopes as never, days: cred.days, rate_limit_per_minute: cred.rate } }); setToken(r.token); return r; }, () => "Credential issued — copy it now")}>Issue service credential</Button>
            {token && <div className="md:col-span-3 rounded-sm border border-gold p-3 text-sm"><p className="mb-1 text-gold">Shown once. Store it in n8n as a Header Auth credential (Authorization: Bearer …).</p><code className="break-all font-mono text-xs">{token}</code><Button size="sm" variant="outline" className="ml-2" onClick={() => { navigator.clipboard.writeText(token); toast.success("Copied"); }}>Copy</Button></div>}
          </div>
          <Table head={["Name", "Organisation", "Scopes", "Prefix", "Expires", "Last used", "State", ""]}>
            {d.credentials.map(c => { const expired = new Date(c.expires_at) < new Date(); return <tr key={c.id} className="border-t border-border">
              <td className="p-2">{c.name}</td><td className="p-2">{orgName(c.organization_id)}{c.business_id ? " · 1 business" : ""}</td><td className="p-2 font-mono text-xs">{c.scopes.join(", ")}</td><td className="p-2 font-mono text-xs">{c.token_prefix}…</td>
              <td className="p-2">{when(c.expires_at)}</td><td className="p-2">{when(c.last_used_at)}</td><td className="p-2"><Badge variant={c.revoked_at || expired ? "destructive" : "default"}>{c.revoked_at ? "revoked" : expired ? "expired" : "active"}</Badge></td>
              <td className="p-2">{!c.revoked_at && <Button size="sm" variant="outline" onClick={() => act(`rv-${c.id}`, () => revokeCredential({ data: { id: c.id } }), () => "Revoked")}>Revoke</Button>}</td></tr>; })}
          </Table>
        </TabsContent>

        <TabsContent value="audit">
          <Table head={["When", "Operation", "Organisation", "Outcome", "HTTP", "Record"]}>
            {d.audit.map(a => <tr key={a.id} className="border-t border-border"><td className="p-2">{when(a.created_at)}</td><td className="p-2 font-mono text-xs">{a.operation}</td><td className="p-2">{a.organization_id ? orgName(a.organization_id) : "—"}</td><td className="p-2">{a.outcome}</td><td className="p-2">{a.status_code}</td><td className="p-2 font-mono text-xs">{a.record_id?.slice(0, 8) ?? "—"}</td></tr>)}
          </Table>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return <div className="overflow-x-auto rounded-sm border border-border"><table className="w-full text-left text-sm"><thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr>{head.map(h => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}

type Catalog = { workflow_key: string; workflow_name: string; event_type: string; agent_key: string | null; description: string; callbacks: string[] };
function WorkflowRow({ c, w, path, busy, tenant, onSave, onTest, onToggle }: { c: Catalog; w?: { enabled: boolean; last_test_status: string | null; last_tested_at: string | null; n8n_workflow_id: string | null }; path: string; busy: string | null; tenant: { businessId: string | null } | null; onSave: (path: string, id: string) => void; onTest: () => void; onToggle: (v: boolean) => void }) {
  const [p, setP] = useState(path);
  const [id, setId] = useState(w?.n8n_workflow_id ?? "");
  const state = !w ? "not registered" : w.enabled ? "active" : w.last_test_status === "passed" ? "tested, disabled" : "inactive";
  return (
    <div className="grid gap-3 rounded-sm border border-border p-4 md:grid-cols-[1.4fr_1fr_auto]">
      <div><p className="font-medium">{c.workflow_name} <Badge variant={w?.enabled ? "default" : "secondary"}>{state}</Badge></p>
        <p className="text-xs text-muted-foreground">{c.description}</p>
        <p className="mt-1 font-mono text-xs text-muted-foreground">on {c.event_type} · agent {c.agent_key ?? "—"} · callbacks {c.callbacks.join(", ")}{w?.last_tested_at ? ` · last test ${w.last_test_status} ${new Date(w.last_tested_at).toLocaleString()}` : ""}</p></div>
      <div className="grid gap-2"><Input value={p} onChange={e => setP(e.target.value)} placeholder="n8n webhook path" aria-label={`${c.workflow_name} webhook path`} /><Input value={id} onChange={e => setId(e.target.value)} placeholder="n8n workflow ID" aria-label={`${c.workflow_name} workflow id`} /></div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => onSave(p, id)}>{w ? "Save" : "Register"}</Button>
        <Button size="sm" variant="outline" disabled={!w || !tenant?.businessId || busy !== null} onClick={onTest}>Test</Button>
        <Switch aria-label={`Enable ${c.workflow_name}`} checked={Boolean(w?.enabled)} disabled={!w || busy !== null} onCheckedChange={onToggle} />
      </div>
    </div>
  );
}
