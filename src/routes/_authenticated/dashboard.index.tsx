import { pageMeta } from "@/lib/page-meta";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  TrendingUp,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  Compass,
  Activity,
  Sunrise,
} from "lucide-react";
import { agents } from "@/lib/agents";
import { isOpenTask } from "@/lib/reliability";
import {
  profileQuery,
  businessQuery,
  latestBriefQuery,
  opportunitiesQuery,
  tasksQuery,
} from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/dashboard/")({
  head: () => pageMeta("Command Center — 5AM CEO", "Your business brief, opportunities, tasks, and executive activity."),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(profileQuery()),
      context.queryClient.ensureQueryData(businessQuery()),
      context.queryClient.ensureQueryData(latestBriefQuery()),
      context.queryClient.ensureQueryData(opportunitiesQuery()),
      context.queryClient.ensureQueryData(tasksQuery()),
    ]);
  },
  component: Dashboard,
});

function Dashboard() {
  const { data: profile } = useSuspenseQuery(profileQuery());
  const { data: business } = useSuspenseQuery(businessQuery());
  const { data: brief } = useSuspenseQuery(latestBriefQuery());
  const { data: opportunities } = useSuspenseQuery(opportunitiesQuery());
  const { data: tasks } = useSuspenseQuery(tasksQuery());


  const firstName =
    profile?.full_name?.split(" ")[0] ?? business?.name ?? "there";
  const now = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const todaysThree = Array.isArray(brief?.todays_three)
    ? (brief?.todays_three as { title: string; detail?: string }[])
    : [];
  const allOpenTasks = tasks.filter(t => isOpenTask(t.status));
  const openTasks = allOpenTasks.slice(0, 5);

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-border/50 pb-8">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-gold">
            {now} · 05:00 AM
          </p>
          <h1 className="mt-2 font-display text-4xl tracking-tight md:text-5xl">
            Good morning, {firstName}.
          </h1>
          <p className="mt-2 text-muted-foreground">
            {brief
              ? "Your team of eight met overnight — including Nova sweeping social mentions. Here's what matters today."
              : "Your team is ready. Generate your first morning brief."}
          </p>
        </div>
        <Link
          to="/dashboard/briefing"
          className="inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground shadow-gold-glow transition hover:opacity-90"
        >
          {brief ? "Read full briefing" : "Generate first brief"}
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </header>

      <section className="grid gap-px overflow-hidden rounded-sm border border-border bg-border md:grid-cols-2 lg:grid-cols-4">
        <Stat label="New Opportunities" value={`${opportunities.length}`} hint="Scout overnight" />
        <Stat label="Open Tasks" value={`${allOpenTasks.length}`} hint="from your team" />
        <Stat
          label="Top Opportunity"
          value={brief?.top_opportunity ? "1" : "—"}
          hint={brief?.top_opportunity?.slice(0, 28) ?? "pending brief"}
          tone="gold"
        />
        <Stat
          label="Biggest Risk"
          value={brief?.biggest_risk ? "1" : "—"}
          hint={brief?.biggest_risk?.slice(0, 28) ?? "pending brief"}
          tone={brief?.biggest_risk ? "warn" : undefined}
        />
      </section>

      {!brief ? (
        <EmptyBrief />
      ) : (
        <section className="grid gap-8 lg:grid-cols-3">
          <Panel
            className="lg:col-span-2"
            icon={Compass}
            title="Today's Opportunities"
            eyebrow="From Scout & Sales"
            action={
              <Link
                to="/dashboard/opportunities"
                className="text-xs text-muted-foreground hover:text-gold"
              >
                View all →
              </Link>
            }
          >
            {opportunities.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No opportunities yet — Scout is still warming up.
              </p>
            ) : (
              <ul className="divide-y divide-border/50">
                {opportunities.slice(0, 5).map((o) => (
                  <li
                    key={o.id}
                    className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="font-medium leading-snug">{o.title}</p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
                        <span>{o.source_agent}</span>
                        <Dot />
                        <span>Status · {o.status}</span>
                      </p>
                    </div>
                    <span className="shrink-0 font-display text-lg text-gold">
                      {Number(o.score).toFixed(0)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel icon={Sparkles} title="Today's Three" eyebrow="From your CEO">
            {todaysThree.length === 0 ? (
              <p className="text-sm text-muted-foreground">No decisions queued.</p>
            ) : (
              <ol className="space-y-4">
                {todaysThree.map((t, i) => (
                  <li key={i} className="border-l-2 border-gold/50 pl-4">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">
                      Decision {i + 1}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed">{t.title}</p>
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          <Panel icon={CheckCircle2} title="Tasks Due" eyebrow="Assigned by your team">
            {openTasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open tasks.</p>
            ) : (
              <ul className="space-y-3">
                {openTasks.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center gap-3 rounded-sm border border-border/50 bg-surface px-3 py-2.5"
                  >
                    <span className="h-3.5 w-3.5 rounded-sm border border-border" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{t.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {t.agent ?? "Team"} · P{t.priority}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            className="lg:col-span-2"
            icon={Activity}
            title="Executive Team"
            eyebrow="Standing roster"
            action={
              <Link
                to="/dashboard/team"
                className="text-xs text-muted-foreground hover:text-gold"
              >
                Open team →
              </Link>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {agents.slice(0, 6).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center gap-3 rounded-sm border border-border/50 bg-surface px-4 py-3"
                >
                  <span className="grid h-9 w-9 place-items-center rounded-sm bg-surface-elevated">
                    <a.icon className="h-4 w-4 text-gold" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {a.name}{" "}
                      <span className="text-muted-foreground">· {a.title}</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {a.blurb}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </section>
      )}
    </div>
  );
}

function EmptyBrief() {
  return (
    <section className="rounded-sm border border-dashed border-border bg-surface p-12 text-center">
      <Sunrise className="mx-auto h-8 w-8 text-gold" strokeWidth={1.5} />
      <h2 className="mt-4 font-display text-2xl">Your first brief is waiting.</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Your AI executive team will generate your morning brief tonight at 5:00 AM
        local time. In the meantime, you can trigger one manually from the briefing page.
      </p>
      <Link
        to="/dashboard/briefing"
        className="mt-6 inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground transition hover:opacity-90"
      >
        Generate now <ArrowUpRight className="h-4 w-4" />
      </Link>
    </section>
  );
}

function Stat({
  label,
  value,
  suffix,
  hint,
  tone,
}: {
  label: string;
  value: string;
  suffix?: string;
  hint?: string;
  tone?: "gold" | "warn";
}) {
  return (
    <div className="bg-surface p-6">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      <p
        className={
          "mt-3 font-display text-4xl tracking-tight " +
          (tone === "gold" ? "text-gold" : tone === "warn" ? "text-[var(--warning)]" : "")
        }
      >
        {value}
        {suffix && <span className="text-base text-muted-foreground">{suffix}</span>}
      </p>
      {hint && (
        <p className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground">
          {tone === "warn" ? (
            <AlertTriangle className="h-3 w-3" />
          ) : (
            <TrendingUp className="h-3 w-3" />
          )}
          {hint}
        </p>
      )}
    </div>
  );
}

function Panel({
  icon: Icon,
  title,
  eyebrow,
  action,
  children,
  className = "",
}: {
  icon: typeof Compass;
  title: string;
  eyebrow?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={"rounded-sm border border-border bg-surface " + className}>
      <div className="flex items-center justify-between border-b border-border/50 px-6 py-4">
        <div className="flex items-center gap-3">
          <Icon className="h-4 w-4 text-gold" strokeWidth={1.75} />
          <div>
            <p className="text-sm font-medium">{title}</p>
            {eyebrow && (
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {eyebrow}
              </p>
            )}
          </div>
        </div>
        {action}
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}

function Dot() {
  return <span className="inline-block h-1 w-1 rounded-full bg-border" />;
}

function StatusDot({ status }: { status: string }) {
  const color =
    status === "Active"
      ? "bg-[var(--success)]"
      : status === "Reporting"
        ? "bg-gold"
        : "bg-muted-foreground/40";
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className={"h-1.5 w-1.5 rounded-full " + color} />
      {status}
    </span>
  );
}
