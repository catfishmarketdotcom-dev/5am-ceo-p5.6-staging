import { saveOrganizationRecord, deleteOrganizationRecord } from "@/lib/organization-records";
import { currentRole, canAdminister, canOperate } from "@/lib/organization-context";
import { pageMeta } from "@/lib/page-meta";
import { ExecutionAdmin } from "@/components/execution-admin";
import { businessClock } from "@/lib/reliability";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Loader2, Save, Settings as SettingsIcon, Plus, X as XIcon } from "lucide-react";
import { agents, type AgentRole } from "@/lib/agents";
import {
  profileQuery,
  businessQuery,
  agentSettingsQuery,
  monitorKeywordsQuery,
  executionStateQuery,
} from "@/lib/queries";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";


export const Route = createFileRoute("/_authenticated/dashboard/settings")({
  head: () => pageMeta("Settings — 5AM CEO", "Manage your business context, listening keywords, and AI executives."),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(profileQuery()),
      context.queryClient.ensureQueryData(businessQuery()),
      context.queryClient.ensureQueryData(agentSettingsQuery()),
      context.queryClient.ensureQueryData(monitorKeywordsQuery()),
      context.queryClient.ensureQueryData(executionStateQuery()),
    ]);
  },
  component: Settings,
});


const STAGES = ["Idea", "Pre-revenue", "Early revenue", "Scaling", "Profitable"];
const SECTORS = ["SaaS", "Agency", "E-commerce", "Consulting", "Creator / Media", "Other"];
const GOALS = [
  "Grow revenue",
  "Raise capital",
  "Hire team",
  "Launch product",
  "Improve retention",
  "Expand to new markets",
];
const CHANNELS = [
  "LinkedIn",
  "X / Twitter",
  "Newsletter",
  "Cold outbound",
  "Inbound SEO",
  "Partnerships",
];

function toggle<T>(arr: T[], v: T) {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

function Settings() {
  const { data: profile } = useSuspenseQuery(profileQuery());
  const { data: business } = useSuspenseQuery(businessQuery());

  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center text-muted-foreground">
        Sign in required.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-12">
      <header className="border-b border-border/50 pb-8">
        <p className="text-xs uppercase tracking-[0.2em] text-gold">Tune your team</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight md:text-5xl">Settings</h1>
        <p className="mt-2 text-muted-foreground">
          Manage your profile and executive team.
        </p>
      </header>

      {canOperate(currentRole()) && <BusinessForm business={business} />}
      <ProfileForm profile={profile} />
      {canAdminister(currentRole()) && <><KeywordsForm /><AgentsForm /></>}
      <ExecutionAdmin />

      <p className="text-xs text-muted-foreground">
        Want a fresh start?{" "}
        <Link to="/onboarding" className="text-gold hover:underline">
          Re-run onboarding
        </Link>
      </p>
    </div>
  );
}


function BusinessForm({ business }: { business: any }) {
  const qc = useQueryClient();
  const [name, setName] = useState(business?.name ?? "");
  const [stage, setStage] = useState<string>(business?.stage ?? STAGES[1]);
  const [sector, setSector] = useState<string>(business?.sector ?? SECTORS[0]);
  const [goals, setGoals] = useState<string[]>(business?.goals ?? []);
  const [channels, setChannels] = useState<string[]>(business?.channels ?? []);
  const [constraints, setConstraints] = useState(business?.constraints ?? "");
  const [voiceNotes, setVoiceNotes] = useState(business?.voice_notes ?? "");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const payload = {
        name,
        stage,
        sector,
        goals,
        channels,
        constraints,
        voice_notes: voiceNotes,
      };
      await saveOrganizationRecord("businesses", payload, business?.id);
      toast.success("Business profile saved");
      qc.invalidateQueries({ queryKey: ["business"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section title="Business profile" subtitle="Context every agent uses to tailor your brief.">
      <Field label="Business name">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
        />
      </Field>
      <Field label="Stage">
        <div className="flex flex-wrap gap-2">
          {STAGES.map((s) => (
            <Pill key={s} active={stage === s} onClick={() => setStage(s)}>
              {s}
            </Pill>
          ))}
        </div>
      </Field>
      <Field label="Sector">
        <div className="flex flex-wrap gap-2">
          {SECTORS.map((s) => (
            <Pill key={s} active={sector === s} onClick={() => setSector(s)}>
              {s}
            </Pill>
          ))}
        </div>
      </Field>
      <Field label="Goals">
        <div className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <Pill key={g} active={goals.includes(g)} onClick={() => setGoals(toggle(goals, g))}>
              {g}
            </Pill>
          ))}
        </div>
      </Field>
      <Field label="Channels">
        <div className="flex flex-wrap gap-2">
          {CHANNELS.map((c) => (
            <Pill
              key={c}
              active={channels.includes(c)}
              onClick={() => setChannels(toggle(channels, c))}
            >
              {c}
            </Pill>
          ))}
        </div>
      </Field>
      <Field label="Constraints">
        <textarea
          value={constraints}
          onChange={(e) => setConstraints(e.target.value)}
          rows={3}
          className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
        />
      </Field>
      <Field label="Voice notes (tone, style, taboos)">
        <textarea
          value={voiceNotes}
          onChange={(e) => setVoiceNotes(e.target.value)}
          rows={3}
          className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
        />
      </Field>
      <SaveButton onClick={save} loading={saving} />
    </Section>
  );
}

function ProfileForm({ profile }: { profile: any }) {
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(profile.full_name ?? "");
  const [wakeHour, setWakeHour] = useState<number>(profile.wake_hour ?? 5);
  const [timezone, setTimezone] = useState<string>(
    profile.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC",
  );
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      businessClock(timezone, new Date());
      const { error } = await supabase
        .from("profiles")
        .update({ full_name: fullName, wake_hour: wakeHour, timezone })
        .eq("id", profile.id);
      if (error) throw error;
      toast.success("Profile saved");
      qc.invalidateQueries({ queryKey: ["profile"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section title="You" subtitle="Your personal name and timezone. Organisation delivery timing is managed in Organisation settings.">
      <Field label="Full name">
        <input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Wake hour (0-23)">
          <input
            type="number"
            min={0}
            max={23}
            value={wakeHour}
            onChange={(e) => setWakeHour(Math.max(0, Math.min(23, Number(e.target.value))))}
            className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
          />
        </Field>
        <Field label="Timezone (IANA)">
          <input
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            placeholder="America/Los_Angeles"
            className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
          />
        </Field>
      </div>
      <SaveButton onClick={save} loading={saving} />
    </Section>
  );
}

function AgentsForm() {
  const [level, setLevel] = useState<"organization" | "business">("organization");
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Agent settings level" className="flex flex-wrap gap-2 text-xs">
        {(["organization", "business"] as const).map((l) => (
          <button key={l} type="button" role="radio" aria-checked={level === l} onClick={() => setLevel(l)}
            className={"rounded-full border px-3 py-1.5 " + (level === l ? "border-gold/60 bg-gold/10 text-gold" : "border-border text-muted-foreground")}>
            {l === "organization" ? "Organisation default" : "This business only"}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Business settings override the organisation default prompt. Pausing at either level pauses the agent for this business.</p>
      <AgentsLevelForm key={level} level={level} />
    </div>
  );
}

function AgentsLevelForm({ level }: { level: "organization" | "business" }) {
  const qc = useQueryClient();
  const { data: allSettings } = useSuspenseQuery(agentSettingsQuery());
  const settings = allSettings.filter((x) => (level === "business" ? x.business_id !== null : x.business_id === null));

  // Local editable state keyed by agent id
  type Row = { enabled: boolean; custom_prompt: string };
  const [rows, setRows] = useState<Record<AgentRole, Row>>(() => {
    const init = {} as Record<AgentRole, Row>;
    for (const a of agents) {
      const s = settings.find((x) => x.agent === a.id);
      init[a.id] = { enabled: s?.enabled ?? true, custom_prompt: s?.custom_prompt ?? "" };
    }
    return init;
  });
  const [savingId, setSavingId] = useState<string | null>(null);

  // Re-sync if server settings change
  useEffect(() => {
    setRows((prev) => {
      const next = { ...prev };
      for (const a of agents) {
        const s = settings.find((x) => x.agent === a.id);
        next[a.id] = {
          enabled: s?.enabled ?? next[a.id]?.enabled ?? true,
          custom_prompt: s?.custom_prompt ?? next[a.id]?.custom_prompt ?? "",
        };
      }
      return next;
    });
  }, [settings]);

  async function save(agentId: AgentRole) {
    setSavingId(agentId);
    try {
      const row = rows[agentId];
      await saveOrganizationRecord("agent_settings", { agent: agentId, enabled: row.enabled, custom_prompt: row.custom_prompt || null, scope: level });
      toast.success("Agent updated");
      qc.invalidateQueries({ queryKey: ["agent_settings"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <Section
      title="Agents"
      subtitle="Pause any executive, or give them a custom prompt that shapes their voice and focus."
    >
      <ul className="divide-y divide-border/50">
        {agents.map((a) => {
          const row = rows[a.id];
          return (
            <li key={a.id} className="space-y-3 py-5 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <a.icon className="h-4 w-4 text-gold" strokeWidth={1.75} />
                  <div>
                    <p className="text-sm font-medium">
                      {a.name}{" "}
                      <span className="text-muted-foreground">· {a.title}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{a.blurb}</p>
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={row.enabled}
                    onChange={(e) =>
                      setRows((r) => ({ ...r, [a.id]: { ...r[a.id], enabled: e.target.checked } }))
                    }
                  />
                  <span className={"relative h-5 w-9 rounded-full transition " + (row.enabled ? "bg-gold/60" : "bg-border")}>
                    <span
                      className={
                        "absolute top-0.5 h-4 w-4 rounded-full bg-foreground transition " +
                        (row.enabled ? "right-0.5" : "left-0.5")
                      }
                    />
                  </span>
                  <span>{row.enabled ? "Enabled" : "Paused"}</span>
                </label>
              </div>
              <textarea
                value={row.custom_prompt}
                onChange={(e) =>
                  setRows((r) => ({ ...r, [a.id]: { ...r[a.id], custom_prompt: e.target.value } }))
                }
                rows={3}
                placeholder={`Custom prompt for ${a.name} (optional). Used in addition to the default persona.`}
                className="w-full rounded-sm border border-border bg-background px-3 py-2.5 font-mono text-xs outline-none focus:border-gold/60"
              />
              <div className="flex justify-end">
                <SaveButton onClick={() => save(a.id)} loading={savingId === a.id} small />
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-sm border border-border bg-surface">
      <div className="border-b border-border/50 px-6 py-4">
        <div className="flex items-center gap-2">
          <SettingsIcon className="h-4 w-4 text-gold" strokeWidth={1.75} />
          <p className="text-sm font-medium">{title}</p>
        </div>
        {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="space-y-5 p-6">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "rounded-full border px-3 py-1.5 text-xs transition " +
        (active
          ? "border-gold/60 bg-gold/10 text-gold"
          : "border-border bg-background text-muted-foreground hover:text-foreground")
      }
    >
      {children}
    </button>
  );
}

function SaveButton({
  onClick,
  loading,
  small,
}: {
  onClick: () => void;
  loading: boolean;
  small?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className={
        "inline-flex items-center gap-2 rounded-sm bg-gold font-medium text-gold-foreground transition hover:opacity-90 disabled:opacity-50 " +
        (small ? "px-3 py-1.5 text-xs" : "px-5 py-2.5 text-sm")
      }
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
      Save
    </button>
  );
}

const KEYWORD_KINDS = [
  { id: "brand", label: "Brand" },
  { id: "competitor", label: "Competitor" },
  { id: "product", label: "Product" },
  { id: "topic", label: "Topic" },
] as const;

function KeywordsForm() {
  const qc = useQueryClient();
  const { data: keywords } = useSuspenseQuery(monitorKeywordsQuery());
  const [text, setText] = useState("");
  const [kind, setKind] = useState<(typeof KEYWORD_KINDS)[number]["id"]>("brand");
  const [adding, setAdding] = useState(false);

  async function add() {
    const keyword = text.trim();
    if (!keyword) return;
    setAdding(true);
    try {
      await saveOrganizationRecord("monitor_keywords", { keyword, kind });
      setText("");
      toast.success("Keyword added");
      qc.invalidateQueries({ queryKey: ["monitor_keywords"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Add failed");
    } finally {
      setAdding(false);
    }
  }

  async function remove(id: string) {
    try { await deleteOrganizationRecord("monitor_keywords", id); }
    catch (e) { return toast.error(e instanceof Error ? e.message : "Delete failed"); }
    qc.invalidateQueries({ queryKey: ["monitor_keywords"] });
  }

  return (
    <Section
      title="Social listening keywords"
      subtitle="Nova (Social CEO) sweeps Reddit, X, and the open web for these terms and lands mentions in your inbox."
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="e.g. your brand, a competitor, a product term"
          className="min-w-[240px] flex-1 rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
        />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
          className="rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none"
        >
          {KEYWORD_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
        <button
          onClick={add}
          disabled={adding || !text.trim()}
          className="inline-flex items-center gap-1.5 rounded-sm bg-gold px-4 py-2.5 text-sm font-medium text-gold-foreground hover:opacity-90 disabled:opacity-50"
        >
          {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Add
        </button>
      </div>

      {keywords.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No keywords yet. Add at least one for the sweep to find anything.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {keywords.map((k) => (
            <li key={k.id}>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background py-1 pl-3 pr-1.5 text-xs">
                <span className="font-medium">{k.keyword}</span>
                <span className="text-muted-foreground">· {k.kind}</span>
                <button
                  onClick={() => remove(k.id)}
                  className="grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground"
                  aria-label={`Remove ${k.keyword}`}
                >
                  <XIcon className="h-3 w-3" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

