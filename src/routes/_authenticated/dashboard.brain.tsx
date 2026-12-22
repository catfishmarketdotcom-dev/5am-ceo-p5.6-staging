import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Brain, Link2, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { getOrganizationData } from "@/lib/organizations.functions";
import { pageMeta } from "@/lib/page-meta";
import { businessQuery, knowledgeQuery } from "@/lib/queries";
import { canOperate, currentRole } from "@/lib/organization-context";
import { deleteOrganizationRecord, saveOrganizationRecord } from "@/lib/organization-records";
import { BusinessDiscovery } from "@/components/business-discovery";

export const Route = createFileRoute("/_authenticated/dashboard/brain")({
  head: () => pageMeta("Business Brain — 5AM CEO", "The operating context your executive agents use for the active business."),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(businessQuery()), context.queryClient.ensureQueryData(knowledgeQuery())]),
  component: BrainPage,
});

const textFields = [
  ["name", "Business name", false], ["sector", "Industry", false], ["country", "Country", false], ["location", "Location", false],
  ["stage", "Stage", false], ["operating_model", "Operating model", false], ["revenue_range", "Annual revenue range", false], ["employee_range", "Employees", false],
  ["challenges", "Challenges", true], ["constraints", "Constraints", true], ["products_services", "Products and services", true],
  ["target_customers", "Target customers", true], ["competitors", "Competitors", true], ["marketing_strategy", "Marketing strategy", true],
  ["voice_notes", "Brand voice", true], ["operating_procedures", "Operating procedures", true],
] as const;
type Biz = NonNullable<Awaited<ReturnType<typeof getOrganizationData>>["business"]>;
type Key = (typeof textFields)[number][0];
const inputClass = "mt-2 w-full rounded-sm border border-border bg-background px-3 py-2 text-sm disabled:opacity-70";

function BrainPage() {
  const { data: business } = useSuspenseQuery(businessQuery());
  if (!business) return <p>Choose a business first.</p>;
  return <div className="mx-auto max-w-4xl space-y-10">
    <header className="border-b border-border pb-6"><p className="flex items-center gap-2 text-xs uppercase tracking-wider text-gold"><Brain className="h-4 w-4" />Business Brain</p><h1 className="mt-2 font-display text-4xl">{business.name}</h1><p className="mt-2 text-sm text-muted-foreground">Every agent reads only this business's brain when working on it.</p></header>
    <BusinessDiscovery key={`discovery:${business.id}`} />
    <BrainForm key={`${business.id}:${business.updated_at}`} business={business} />
    <Knowledge />
  </div>;
}

function BrainForm({ business }: { business: Biz }) {
  const qc = useQueryClient();
  const editable = canOperate(currentRole());
  const [form, setForm] = useState<Record<Key, string>>(() => Object.fromEntries(textFields.map(([k]) => [k, String((business as unknown as Record<string, unknown>)[k] ?? "")])) as Record<Key, string>);
  const [goals, setGoals] = useState((business.goals ?? []).join(", "));
  const [channels, setChannels] = useState((business.channels ?? []).join(", "));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const payload: Record<string, unknown> = Object.fromEntries(textFields.map(([k]) => [k, k === "name" ? form[k].trim() : form[k].trim() || null]));
      payload["goals"] = goals.split(",").map(s => s.trim()).filter(Boolean);
      payload["channels"] = channels.split(",").map(s => s.trim()).filter(Boolean);
      await saveOrganizationRecord("businesses", payload, business.id);
      await qc.invalidateQueries(); toast.success("Business Brain saved");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Save failed"); } finally { setBusy(false); }
  }
  return <section className="space-y-4"><h2 className="font-display text-2xl">Profile</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      {textFields.map(([k, label, long]) => <label key={k} className={"text-sm " + (long ? "sm:col-span-2" : "")}>{label}
        {long ? <textarea rows={3} disabled={!editable} className={inputClass} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />
          : <input disabled={!editable} className={inputClass} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />}</label>)}
      <label className="text-sm">Goals (comma separated)<input disabled={!editable} className={inputClass} value={goals} onChange={e => setGoals(e.target.value)} /></label>
      <label className="text-sm">Channels (comma separated)<input disabled={!editable} className={inputClass} value={channels} onChange={e => setChannels(e.target.value)} /></label>
    </div>
    {editable ? <Button disabled={busy || form.name.trim().length < 2} onClick={save}><Save />Save Business Brain</Button> : <p className="text-xs text-muted-foreground">Your role can view but not edit this business.</p>}
  </section>;
}

function Knowledge() {
  const qc = useQueryClient();
  const { data: items } = useSuspenseQuery(knowledgeQuery());
  const editable = canOperate(currentRole());
  const [draft, setDraft] = useState({ kind: "note" as "note" | "link" | "document", title: "", content: "", url: "" });
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true);
    try {
      await saveOrganizationRecord("business_knowledge", { kind: draft.kind, title: draft.title, content: draft.content || null, url: draft.url || null });
      setDraft({ kind: "note", title: "", content: "", url: "" }); await qc.invalidateQueries({ queryKey: ["business_knowledge"] }); toast.success("Knowledge source added");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not add"); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    try { await deleteOrganizationRecord("business_knowledge", id); await qc.invalidateQueries({ queryKey: ["business_knowledge"] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not remove"); }
  }
  return <section className="space-y-4 border-t border-border pt-6"><h2 className="font-display text-2xl">Strategic documents and knowledge</h2>
    {items.length === 0 ? <p className="text-sm text-muted-foreground">No knowledge sources yet.</p> : <ul className="divide-y divide-border/50">{items.map(k => <li key={k.id} className="flex items-start justify-between gap-4 py-3"><div className="min-w-0"><p className="text-sm font-medium">{k.title} <span className="text-xs text-muted-foreground">· {k.kind}</span></p>{k.url && <a href={k.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-gold underline"><Link2 className="h-3 w-3" />{k.url}</a>}{k.content && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{k.content}</p>}</div>{editable && <button aria-label={`Remove ${k.title}`} onClick={() => remove(k.id)} className="text-muted-foreground hover:text-foreground"><Trash2 className="h-4 w-4" /></button>}</li>)}</ul>}
    {editable && <div className="grid gap-3 rounded-sm border border-border bg-surface p-4 sm:grid-cols-2">
      <label className="text-sm">Type<select className={inputClass} value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value as typeof draft.kind })}><option value="note">Note</option><option value="link">Link</option><option value="document">Document text</option></select></label>
      <label className="text-sm">Title<input aria-label="Knowledge title" className={inputClass} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
      <label className="text-sm sm:col-span-2">Link (https, optional)<input className={inputClass} value={draft.url} onChange={e => setDraft({ ...draft, url: e.target.value })} /></label>
      <label className="text-sm sm:col-span-2">Content<textarea aria-label="Knowledge content" rows={4} className={inputClass} value={draft.content} onChange={e => setDraft({ ...draft, content: e.target.value })} /></label>
      <Button className="sm:col-span-2 sm:w-fit" disabled={busy || !draft.title.trim()} onClick={add}><Plus />Add knowledge source</Button>
    </div>}
  </section>;
}
