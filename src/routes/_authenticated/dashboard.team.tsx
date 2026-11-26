import { pageMeta } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { agents } from "@/lib/agents";
import { agentLogsQuery, tasksQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/dashboard/team")({
  head: () => pageMeta("Executive Team — 5AM CEO", "View the eight executive identities and recorded activity."),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(agentLogsQuery(200)),
      context.queryClient.ensureQueryData(tasksQuery()),
    ]);
  },
  component: Team,
});

function Team() {
  const { data: logs } = useSuspenseQuery(agentLogsQuery(200));
  const { data: tasks } = useSuspenseQuery(tasksQuery());

  // Compute per-agent runtime stats from real data
  const now = Date.now();
  const stats = new Map<
    string,
    { lastReport?: Date; actions: number; tasksDone: number; tasksOpen: number }
  >();
  for (const a of agents) stats.set(a.id, { actions: 0, tasksDone: 0, tasksOpen: 0 });

  for (const l of logs) {
    const key = (l.agent ?? "").toLowerCase();
    const s = stats.get(key);
    if (!s) continue;
    s.actions += 1;
    const created = new Date(l.created_at);
    if (!s.lastReport || created > s.lastReport) s.lastReport = created;
  }
  for (const t of tasks) {
    const key = (t.agent ?? "").toLowerCase();
    const s = stats.get(key);
    if (!s) continue;
    if (t.status === "done") s.tasksDone += 1;
    else s.tasksOpen += 1;
  }

  function statusOf(lastReport?: Date) {
    if (!lastReport) return "Idle";
    const hours = (now - lastReport.getTime()) / 36e5;
    if (hours < 2) return "Reporting";
    if (hours < 24) return "Active";
    return "Idle";
  }

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      <header className="border-b border-border/50 pb-8">
        <p className="text-xs uppercase tracking-[0.2em] text-gold">Your boardroom</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight md:text-5xl">
          Executive Team
        </h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Seven specialised AI executives reporting to you.
        </p>
      </header>

      <section className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((a) => {
          const s = stats.get(a.id) ?? { actions: 0, tasksDone: 0, tasksOpen: 0 };
          const status = statusOf(s.lastReport);
          const lastLabel = s.lastReport
            ? s.lastReport.toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })
            : "No activity yet";
          return (
            <article
              key={a.id}
              className="group relative overflow-hidden rounded-sm border border-border bg-surface p-7 transition hover:border-gold/60 hover:bg-surface-elevated"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-4">
                  <span className="grid h-12 w-12 place-items-center rounded-sm bg-surface-elevated">
                    <a.icon className="h-5 w-5 text-gold" strokeWidth={1.5} />
                  </span>
                  <div>
                    <p className="font-display text-2xl leading-tight">{a.name}</p>
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">
                      {a.title}
                    </p>
                  </div>
                </div>
                <span
                  className={
                    "rounded-full px-2.5 py-0.5 text-[10px] uppercase tracking-wider " +
                    (status === "Active"
                      ? "bg-[var(--success)]/10 text-[var(--success)]"
                      : status === "Reporting"
                        ? "bg-gold/10 text-gold"
                        : "bg-muted text-muted-foreground")
                  }
                >
                  {status}
                </span>
              </div>

              <p className="mt-5 text-sm leading-relaxed text-muted-foreground">{a.blurb}</p>

              <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-border/50 pt-5 text-xs">
                <Metric label="Actions" value={`${s.actions}`} />
                <Metric label="Tasks done" value={`${s.tasksDone}`} />
                <Metric label="Tasks open" value={`${s.tasksOpen}`} />
              </dl>

              <div className="mt-5 text-xs text-muted-foreground">Last report · {lastLabel}</div>
            </article>
          );
        })}
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-display text-xl text-foreground">{value}</dd>
    </div>
  );
}
