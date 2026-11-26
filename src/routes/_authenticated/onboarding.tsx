import { createOrganization, getOrganizationContext, selectOrganization } from "@/lib/organizations.functions";
import { setTenant } from "@/lib/organization-context";
import { saveOrganizationRecord } from "@/lib/organization-records";
import { pageMeta } from "@/lib/page-meta";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ArrowRight, Loader2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => pageMeta("Onboarding — 5AM CEO", "Set the business context for your 5AM CEO executive team."),
  component: Onboarding,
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
const REVENUE = ["Pre-revenue", "Under $100K", "$100K–$1M", "$1M–$10M", "$10M+"];
const EMPLOYEES = ["Just me", "2–10", "11–50", "51–200", "200+"];
const inputCls = "w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60";
const CHANNELS = ["LinkedIn", "X / Twitter", "Newsletter", "Cold outbound", "Inbound SEO", "Partnerships"];

function toggle(arr: string[], v: string) {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

function Onboarding() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [stage, setStage] = useState(STAGES[1]);
  const [sector, setSector] = useState(SECTORS[0]);
  const [goals, setGoals] = useState<string[]>([]);
  const [channels, setChannels] = useState<string[]>([]);
  const [constraints, setConstraints] = useState("");
  const [country, setCountry] = useState("");
  const [revenueRange, setRevenueRange] = useState(REVENUE[0]);
  const [employeeRange, setEmployeeRange] = useState(EMPLOYEES[0]);
  const [challenges, setChallenges] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [wakeHour, setWakeHour] = useState(5);
  const [notification, setNotification] = useState<"email" | "in_app" | "none">("email");
  useEffect(() => { setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"); }, []);

  const submit = useMutation({
    mutationFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id;
      if (!uid) throw new Error("Not signed in");
      const tz = timezone.trim() || "UTC";
      try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { throw new Error("Enter a valid timezone, e.g. Africa/Lagos or Europe/London."); }

      const state = await getOrganizationContext();
      const organizationId = state.active?.id ?? (await createOrganization({ data: { name, timezone: tz } })).id;
      setTenant({ organizationId, businessId: null }, uid, state.active?.role ?? "owner");
      const { id: businessId } = await saveOrganizationRecord("businesses", { name, stage, sector, goals, channels, constraints, country: country || null, revenue_range: revenueRange, employee_range: employeeRange, challenges: challenges || null, notification_preference: notification });
      await selectOrganization({ data: { organizationId, businessId } });
      setTenant({ organizationId, businessId }, uid, state.active?.role ?? "owner");

      const { error: profErr } = await supabase
        .from("profiles")
        .update({ timezone: tz, wake_hour: wakeHour, onboarded_at: new Date().toISOString() })
        .eq("id", uid);
      if (profErr) throw profErr;
    },
    onSuccess: () => {
      qc.invalidateQueries();
      navigate({ to: "/dashboard" });
    },
  });

  const canNext =
    step === 0 ? name.trim().length > 1 : step === 1 ? goals.length > 0 : channels.length > 0;

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
      <p className="text-xs uppercase tracking-[0.2em] text-gold">Step {step + 1} of 3</p>
      <h1 className="mt-2 font-display text-3xl tracking-tight md:text-4xl">
        {step === 0
          ? "Tell us about your business"
          : step === 1
            ? "What are you trying to win?"
            : "Where do you operate?"}
      </h1>
      <p className="mt-2 text-muted-foreground">
        {step === 0
          ? "Your agents will tailor every brief to this context."
          : step === 1
            ? "Pick the goals that matter for the next 90 days."
            : "Channels and constraints your CEO agent needs to respect."}
      </p>

      <div className="mt-10 space-y-6 rounded-sm border border-border bg-surface p-8">
        {step === 0 && (
          <>
            <Field label="Business name">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Acme Robotics"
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
            <Field label="Country">
              <input aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Nigeria" className={inputCls} />
            </Field>
            <Field label="Annual revenue range">
              <div className="flex flex-wrap gap-2">{REVENUE.map((r) => <Pill key={r} active={revenueRange === r} onClick={() => setRevenueRange(r)}>{r}</Pill>)}</div>
            </Field>
            <Field label="Employees">
              <div className="flex flex-wrap gap-2">{EMPLOYEES.map((r) => <Pill key={r} active={employeeRange === r} onClick={() => setEmployeeRange(r)}>{r}</Pill>)}</div>
            </Field>
          </>
        )}

        {step === 1 && (
          <>
          <Field label="Goals (pick any)">
            <div className="flex flex-wrap gap-2">
              {GOALS.map((g) => (
                <Pill key={g} active={goals.includes(g)} onClick={() => setGoals(toggle(goals, g))}>
                  {g}
                </Pill>
              ))}
            </div>
          </Field>
          <Field label="Main challenges (optional)">
            <textarea aria-label="Main challenges" value={challenges} onChange={(e) => setChallenges(e.target.value)} rows={3} placeholder="Long sales cycles, inconsistent lead flow." className={inputCls} />
          </Field>
          </>
        )}

        {step === 2 && (
          <>
            <Field label="Channels you use">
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
            <Field label="Constraints (budget, time, team size — optional)">
              <textarea
                value={constraints}
                onChange={(e) => setConstraints(e.target.value)}
                rows={3}
                placeholder="Solo founder, 10 hrs/week on growth, $2K/mo marketing budget."
                className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Timezone (detected — edit if wrong)">
                <input aria-label="Timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Brief wake-up time">
                <select aria-label="Brief wake-up time" value={wakeHour} onChange={(e) => setWakeHour(Number(e.target.value))} className={inputCls}>
                  {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
                </select>
              </Field>
            </div>
            <Field label="Notify me about new briefs">
              <div className="flex flex-wrap gap-2">
                {([["email", "Email"], ["in_app", "In the app"], ["none", "Don't notify"]] as const).map(([v, l]) => <Pill key={v} active={notification === v} onClick={() => setNotification(v)}>{l}</Pill>)}
              </div>
            </Field>
          </>
        )}
      </div>

      {submit.isError && (
        <p className="mt-4 text-sm text-[var(--destructive)]">
          {submit.error instanceof Error ? submit.error.message : "Something went wrong"}
        </p>
      )}

      <div className="mt-6 flex items-center justify-between">
        <button
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
          className="text-sm text-muted-foreground transition hover:text-foreground disabled:opacity-40"
        >
          ← Back
        </button>
        {step < 2 ? (
          <button
            disabled={!canNext}
            onClick={() => setStep(step + 1)}
            className="inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground transition hover:opacity-90 disabled:opacity-40"
          >
            Continue <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            disabled={!canNext || submit.isPending}
            onClick={() => submit.mutate()}
            className="inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground transition hover:opacity-90 disabled:opacity-40"
          >
            {submit.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                Enter command center <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        )}
      </div>
    </div>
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
