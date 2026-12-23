import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, ExternalLink, Globe, History, Loader2, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { decideFinding, startDiscovery } from "@/lib/discovery.functions";
import { discoveryField, validateWebsiteUrl, type DiscoveryResult } from "@/lib/discovery";
import { discoveryQuery } from "@/lib/queries";
import { canOperate, currentRole, currentTenant } from "@/lib/organization-context";

const inputClass = "mt-2 w-full rounded-sm border border-border bg-background px-3 py-2 text-sm disabled:opacity-70";
const stageLabels: Record<string, string> = { checking: "Checking the address and the site's access rules", reading: "Reading pages", extracting: "Analysing what the pages say", saving: "Saving findings for review", done: "Finished" };
const pageStatus: Record<string, string> = { read: "read", failed: "could not be read", blocked_by_robots: "not read — the site disallows it", empty: "no readable text", redirected_offsite: "not read — it led to another site", skipped_budget: "not read — usage ceiling reached" };
const evidenceLabel: Record<string, string> = { verified: "Quote found on page", unverified: "Quote not found on page", conflicting: "Conflicts with another finding" };
const originLabel: Record<string, string> = { sealed_provider: "Sealed website evidence", founder_edit: "Written by a reviewer", unsealed: "Unsealed result" };
const actionLabel: Record<string, string> = { accepted: "Accepted", edited: "Edited and applied", rejected: "Rejected", superseded: "Set aside" };
const fieldLabel = (key: string) => discoveryField(key)?.label ?? key;

function resultMessage(result: DiscoveryResult): { ok: boolean; text: string } {
  switch (result.status) {
    case "completed": return { ok: true, text: `${result.findings} finding${result.findings === 1 ? "" : "s"} ready for review.` };
    case "no_findings": return { ok: true, text: "The pages were read, but nothing usable with evidence was found." };
    case "in_progress": return { ok: false, text: "A discovery is already running for this business." };
    case "duplicate": return { ok: false, text: `This website was analysed moments ago. You can run it again after ${new Date(result.retryAt).toLocaleTimeString()}.` };
    case "limit_reached": return { ok: false, text: `The daily limit of ${result.limit} runs for this ${result.scope === "business" ? "business" : "organisation"} has been reached. Try again after ${new Date(result.retryAt).toLocaleString()}.` };
    case "failed": return { ok: false, text: result.message };
  }
}

type Pending = { findingId: string; action: "accept" | "edit"; value: string; field: string; current: string };

export function BusinessDiscovery() {
  const qc = useQueryClient();
  const editable = canOperate(currentRole());
  const [url, setUrl] = useState("");
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [confirm, setConfirm] = useState<Pending | null>(null);
  const start = useServerFn(startDiscovery);
  const decide = useServerFn(decideFinding);

  const run = useMutation({
    mutationFn: () => start({ data: { ...currentTenant(), url } }),
    onSuccess: (result) => { const m = resultMessage(result); if (m.ok) toast.success(m.text); else toast.error(m.text); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Discovery could not start."),
    onSettled: () => qc.invalidateQueries({ queryKey: ["discovery"] }),
  });
  const { data, isPending, isError } = useQuery({ ...discoveryQuery(), refetchInterval: (query) => run.isPending || query.state.data?.runs.some((r) => r.status === "running") ? 1500 : false });

  const decision = useMutation({
    mutationFn: (input: { findingId: string; action: "accept" | "edit" | "reject"; value?: string; confirmReplace?: boolean; field: string }) =>
      decide({ data: { ...currentTenant(), findingId: input.findingId, action: input.action, confirmReplace: input.confirmReplace ?? false, ...(input.value === undefined ? {} : { value: input.value }) } }),
    onSuccess: async (result, input) => {
      if (result.status === "confirmation_required") {
        if (input.action !== "reject") setConfirm({ findingId: input.findingId, action: input.action, value: input.value ?? "", field: input.field, current: result.current_value });
        return;
      }
      setConfirm(null); setEditing(null);
      if (result.status === "error") toast.error(result.message);
      else if (result.status === "already_decided") toast.message("This finding was already decided.");
      else if (result.status === "rejected") toast.success("Finding rejected. The Business Brain was not changed.");
      else toast.success(result.replaced_existing ? `${fieldLabel(input.field)} replaced.` : `${fieldLabel(input.field)} added to the Business Brain.`);
      await Promise.all([qc.invalidateQueries({ queryKey: ["discovery"] }), qc.invalidateQueries({ queryKey: ["business"] })]);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "The decision could not be saved."),
  });

  const latest = data?.runs[0];
  const urlOk = validateWebsiteUrl(url).ok;
  const busy = run.isPending || latest?.status === "running";

  return <section className="space-y-5 border-t border-border pt-6" aria-labelledby="discovery-heading">
    <div>
      <h2 id="discovery-heading" className="flex items-center gap-2 font-display text-2xl"><Globe className="h-5 w-5 text-gold" />Discover from website</h2>
      <p className="mt-1 text-sm text-muted-foreground">Reads up to three public pages (Home, About, Pricing) and suggests Business Brain details with the quote each came from. Nothing changes until you accept it.</p>
      {data?.mode === "fixture" && <p role="note" className="mt-2 rounded-sm border border-gold/40 bg-gold/10 px-3 py-2 text-xs text-gold">Test mode: no real website is contacted. Runs return fixed sample findings so the review steps can be checked.</p>}
      {data?.mode === "off" && <p role="note" className="mt-2 rounded-sm border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">Website discovery is not switched on for this environment yet.</p>}
    </div>

    {editable && <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (urlOk && !busy) run.mutate(); }}>
      <label className="text-sm">Website address
        <input type="url" inputMode="url" placeholder="https://www.example.com" className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} aria-describedby="discovery-url-help" />
      </label>
      <Button type="submit" disabled={!urlOk || busy || data?.mode === "off"}>{busy ? <Loader2 className="animate-spin" /> : <Globe />}{busy ? "Discovering…" : "Discover"}</Button>
      <p id="discovery-url-help" className="text-xs text-muted-foreground sm:col-span-2">{url && !urlOk ? "Enter a full public address starting with https:// — internal or numeric addresses are not accepted." : "Public https addresses only."}</p>
    </form>}

    {isPending ? <p className="text-sm text-muted-foreground">Loading discovery…</p> : isError || !data ? <p className="text-sm text-destructive">Discovery records could not be loaded.</p> : <>
      {latest && <div role="status" aria-live="polite" className="rounded-sm border border-border bg-surface p-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 truncate font-medium">{latest.website_url}</span>
          <Badge variant={latest.status === "failed" ? "destructive" : "secondary"}>{latest.status === "running" ? "In progress" : latest.status === "completed" ? "Completed" : latest.status === "no_findings" ? "Nothing found" : "Failed"}</Badge>
          {latest.provider_mode === "fixture" && <Badge variant="outline">Test data</Badge>}
        </div>
        <p className="mt-2 text-muted-foreground">{latest.status === "running" ? `${stageLabels[latest.stage] ?? "Working"}…` : latest.status === "failed" ? latest.error_message : `${latest.findings_count} finding${latest.findings_count === 1 ? "" : "s"} saved${latest.discarded_count ? `, ${latest.discarded_count} set aside for missing or unusable evidence` : ""}.`}</p>
        {latest.pages.length > 0 && <ul className="mt-2 space-y-1 text-xs text-muted-foreground">{latest.pages.map((p) => <li key={p.url} className="truncate"><span className="capitalize text-foreground">{p.kind}</span> · {pageStatus[p.status] ?? p.status} · {p.url}</li>)}</ul>}
        <details className="mt-3 text-xs text-muted-foreground">
          <summary className="cursor-pointer text-foreground">Usage and cost</summary>
          <div className="mt-2 space-y-1">
            <p>Page read attempts: {latest.usage.scrape?.attempts ?? "unknown"} · Pages read: {latest.usage.scrape?.pages ?? "unknown"}</p>
            <p>AI calls: {latest.usage.ai?.calls ?? "unknown"} · Input tokens: {latest.usage.ai?.input_tokens ?? "not measured"} · Output tokens: {latest.usage.ai?.output_tokens ?? "not measured"}</p>
            <p>{latest.provider_mode === "fixture" ? "Test run — no provider credits used. Token counts are not measured." : `AI cost: ${latest.usage.ai?.cost_credits === null || latest.usage.ai?.cost_credits === undefined ? "unknown" : `${latest.usage.ai.cost_credits} credits (${latest.usage.ai.cost_status ?? "unknown"})`} · Page reading cost: ${latest.usage.scrape?.credits ?? "unknown"} credits (${latest.usage.scrape?.cost_status ?? "unknown"})`}</p>
          </div>
        </details>
        <p className="mt-2 text-xs text-muted-foreground">Started {new Date(latest.started_at).toLocaleString()}</p>
      </div>}

      <div>
        <h3 className="font-display text-xl">Findings to review <span className="text-sm text-muted-foreground">({data.findings.length})</span></h3>
        {data.findings.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No findings are waiting for review.</p> : <ul className="mt-3 space-y-4">{data.findings.map((f) => {
          const current = data.current[f.field_key] ?? "";
          const isEditing = editing?.id === f.id;
          return <li key={f.id} className="rounded-sm border border-border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs uppercase tracking-wider text-gold">{fieldLabel(f.field_key)}</p>
              <Badge variant={f.validation_status === "verified" ? "secondary" : "outline"}>{evidenceLabel[f.validation_status] ?? f.validation_status}</Badge>
              {!f.sealed && <Badge variant="outline">Unsealed result</Badge>}
              <span className="text-xs text-muted-foreground">Confidence {Math.round(f.confidence * 100)}%</span>
            </div>
            {isEditing ? <label className="mt-2 block text-sm">Value to save<textarea rows={3} className={inputClass} value={editing.value} onChange={(e) => setEditing({ id: f.id, value: e.target.value })} /></label>
              : <p className="mt-2 text-sm">{f.suggested_value}</p>}
            <blockquote className="mt-3 border-l-2 border-gold/50 pl-3 text-sm italic text-muted-foreground">“{f.evidence_snippet}”</blockquote>
            <a href={f.source_url} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex max-w-full items-center gap-1 text-xs text-gold underline"><ExternalLink className="h-3 w-3 shrink-0" /><span className="truncate">{f.source_url}</span></a>
            <p className="mt-2 text-xs text-muted-foreground">{current ? <>Current value: <span className="text-foreground">{current}</span></> : "This Business Brain field is currently empty."}</p>
            {editable && <div className="mt-3 flex flex-wrap gap-2">
              {isEditing ? <>
                <Button size="sm" disabled={decision.isPending || !editing.value.trim()} onClick={() => decision.mutate({ findingId: f.id, action: "edit", value: editing.value, field: f.field_key })}><Check />Save edited value</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
              </> : <>
                <Button size="sm" disabled={decision.isPending || f.validation_status === "unverified" || !f.sealed} title={!f.sealed ? "This result was not sealed by the server. Edit or reject it." : f.validation_status === "unverified" ? "The quote was not found on the page. Edit or reject it." : undefined} onClick={() => decision.mutate({ findingId: f.id, action: "accept", field: f.field_key })}><Check />Accept</Button>
                <Button size="sm" variant="outline" disabled={decision.isPending} onClick={() => setEditing({ id: f.id, value: f.suggested_value })}><Pencil />Edit</Button>
                <Button size="sm" variant="ghost" disabled={decision.isPending} onClick={() => decision.mutate({ findingId: f.id, action: "reject", field: f.field_key })}><X />Reject</Button>
              </>}
            </div>}
          </li>;
        })}</ul>}
      </div>

      <div>
        <h3 className="flex items-center gap-2 font-display text-xl"><History className="h-4 w-4" />Review history</h3>
        {data.reviews.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No decisions yet.</p> : <ul className="mt-2 divide-y divide-border/50">{data.reviews.map((r) => <li key={r.id} className="py-3 text-sm">
          <p><span className="font-medium">{actionLabel[r.action] ?? r.action}</span> · {fieldLabel(r.field_key)} <span className="text-xs text-muted-foreground">· {originLabel[r.evidence_origin] ?? r.evidence_origin} </span><span className="text-xs text-muted-foreground">· {new Date(r.created_at).toLocaleString()}</span></p>
          <p className="mt-1 text-muted-foreground">{r.applied_value ? <>Saved: <span className="text-foreground">{r.applied_value}</span></> : <>Suggested: {r.suggested_value}</>}</p>
          {r.replaced_existing && r.previous_value && <p className="mt-1 text-xs text-muted-foreground">Replaced: {r.previous_value}</p>}
        </li>)}</ul>}
      </div>
    </>}

    <AlertDialog open={confirm !== null} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Replace the current {confirm ? fieldLabel(confirm.field).toLowerCase() : "value"}?</AlertDialogTitle>
          <AlertDialogDescription asChild><div className="space-y-3 text-sm">
            <p>This field already has a value. Replacing it cannot be undone from here, but the old value stays in the review history.</p>
            <p><span className="text-xs uppercase tracking-wider text-muted-foreground">Current</span><br /><span className="text-foreground">{confirm?.current}</span></p>
            <p><span className="text-xs uppercase tracking-wider text-muted-foreground">New</span><br /><span className="text-foreground">{confirm?.action === "edit" ? confirm.value : data?.findings.find((f) => f.id === confirm?.findingId)?.suggested_value}</span></p>
          </div></AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep current value</AlertDialogCancel>
          <AlertDialogAction disabled={decision.isPending} onClick={(e) => { e.preventDefault(); if (confirm) decision.mutate({ findingId: confirm.findingId, action: confirm.action, field: confirm.field, confirmReplace: true, ...(confirm.action === "edit" ? { value: confirm.value } : {}) }); }}>Replace value</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
