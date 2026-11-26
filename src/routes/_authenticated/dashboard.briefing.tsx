import { currentTenant, currentRole, canOperate, canReview } from "@/lib/organization-context";
import { pageMeta } from "@/lib/page-meta";
import { Button } from "@/components/ui/button";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sunrise, Loader2, RefreshCw, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import {
  profileQuery,
  businessQuery,
  latestBriefQuery,
  opportunitiesQuery,
  tasksQuery,
} from "@/lib/queries";
import { generateBrief } from "@/lib/briefs.functions";
import { TeamContributions } from "@/components/team-contributions";

export const Route = createFileRoute("/_authenticated/dashboard/briefing")({
  head: () => pageMeta("Morning Brief — 5AM CEO", "Read your personalized evidence-based executive briefing."),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(profileQuery()),
      context.queryClient.ensureQueryData(businessQuery()),
      context.queryClient.ensureQueryData(latestBriefQuery()),
      context.queryClient.ensureQueryData(opportunitiesQuery()),
      context.queryClient.ensureQueryData(tasksQuery()),
    ]);
  },
  component: Briefing,
});

function Briefing() {
  const { data: profile } = useSuspenseQuery(profileQuery());
  const { data: business } = useSuspenseQuery(businessQuery());
  const { data: brief } = useSuspenseQuery(latestBriefQuery());
  const { data: opportunities } = useSuspenseQuery(opportunitiesQuery());
  const { data: tasks } = useSuspenseQuery(tasksQuery());
  const qc = useQueryClient();
  const generate = useServerFn(generateBrief);

  const mutation = useMutation({
    mutationFn: () => generate({ data: { ...currentTenant(), regenerate: Boolean(brief) } }),
    onSuccess: async (result) => {
      if (result.status === "in_progress") { toast.message("Your daily brief is already being generated. Please check again shortly."); return; }
      toast.success(result.status === "reused" ? "Your existing daily brief is ready." : "Your morning brief is ready.");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["briefs"] }),
        qc.invalidateQueries({ queryKey: ["opportunities"] }),
        qc.invalidateQueries({ queryKey: ["tasks"] }),
        qc.invalidateQueries({ queryKey: ["execution_state"] }),
      ]);
    },
    onError: (e: unknown) => {
      const msg = e instanceof Error ? e.message : "Failed to generate brief";
      toast.error(msg);
    },
    onSettled: () => { qc.invalidateQueries({ queryKey: ["execution_state"] }); },
  });


  const firstName = profile?.full_name?.split(" ")[0] ?? business?.name ?? "founder";
  const todaysThree = Array.isArray(brief?.todays_three)
    ? (brief?.todays_three as { title: string; detail: string }[])
    : [];
  const revenue = (brief?.revenue_snapshot ?? {}) as {
    forecast?: string;
    confidence?: string;
    note?: string;
  };
  const briefDate = brief
    ? new Date(brief.brief_date + "T00:00").toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
    : null;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-center justify-between">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Dashboard
        </Link>
        <Button variant="outline"
          onClick={() => mutation.mutate()}
          disabled={!canOperate(currentRole()) || mutation.isPending}
          className="inline-flex items-center gap-2 rounded-sm border border-border bg-surface px-4 py-2 text-xs font-medium uppercase tracking-wider transition hover:border-gold hover:text-gold disabled:opacity-50"
        >
          {mutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {brief ? "Regenerate" : "Generate brief"}
        </Button>
      </div>
      {mutation.isError && <p role="alert" className="mb-6 text-sm text-destructive">{mutation.error instanceof Error ? mutation.error.message : "Brief generation failed. Please retry."}</p>}
      {mutation.data?.status === "in_progress" && <p role="status" className="mb-6 text-sm text-muted-foreground">Your daily brief is already being generated. Please check again shortly.</p>}

      {!brief ? (
        <EmptyState
          loading={!canOperate(currentRole()) || mutation.isPending}
          onGenerate={() => mutation.mutate()}
          name={firstName}
        />
      ) : (
        <>
          <header className="mb-10 text-center">
            <Sunrise className="mx-auto h-6 w-6 text-gold" strokeWidth={1.5} />
            <p className="mt-3 text-xs uppercase tracking-[0.25em] text-gold">
              {briefDate} · {profile?.timezone ?? "UTC"}
            </p>
            <h1 className="mt-3 font-display text-5xl tracking-tight">
              Good morning, {firstName}.
            </h1>
            {brief.summary && (
              <p className="mx-auto mt-3 max-w-xl text-muted-foreground">{brief.summary}</p>
            )}
          </header>

          <article className="space-y-10 rounded-sm border border-border bg-surface p-10 shadow-elegant">
            <Section title="Team contributions">
              <TeamContributions briefId={brief.id} />
            </Section>

            <Section title="Today's top opportunity">
              <p>{brief.top_opportunity ?? "—"}</p>
            </Section>

            <Section title="Today's biggest risk">
              <p>{brief.biggest_risk ?? "—"}</p>
            </Section>

            <Section title="Top 3 decisions">
              <ol className="list-decimal space-y-3 pl-5">
                {todaysThree.map((t, i) => (
                  <li key={i}>
                    <span className="text-foreground">{t.title}.</span>{" "}
                    <span className="text-muted-foreground">{t.detail}</span>
                  </li>
                ))}
              </ol>
            </Section>

            {(revenue.forecast || revenue.note) && (
              <Section title="Revenue">
                <p>
                  {revenue.note}{" "}
                  {revenue.forecast && (
                    <>
                      Forecast: <span className="text-gold">{revenue.forecast}</span>
                      {revenue.confidence && ` (${revenue.confidence})`}.
                    </>
                  )}
                </p>
              </Section>
            )}

            {opportunities.length > 0 && (
              <Section title="On the table">
                <ul className="space-y-3">
                  {opportunities.slice(0, 5).map((o) => (
                    <li key={o.id} className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-foreground">{o.title}</p>
                        <p className="text-sm">{o.summary}</p>
                      </div>
                      <span className="shrink-0 font-display text-gold">
                        {Number(o.score).toFixed(0)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {tasks.length > 0 && (
              <Section title="Dispatched to your team">
                <ul className="space-y-2">
                  {tasks.filter(t => t.brief_id === brief.id && t.status !== "archived").slice(0, 6).map((t) => (
                    <li key={t.id}>
                      <span className="text-foreground">{t.agent}:</span> {t.title}
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </article>
        </>
      )}
    </div>
  );
}

function EmptyState({
  loading,
  onGenerate,
  name,
}: {
  loading: boolean;
  onGenerate: () => void;
  name: string;
}) {
  return (
    <div className="rounded-sm border border-dashed border-border bg-surface p-16 text-center">
      <Sunrise className="mx-auto h-8 w-8 text-gold" strokeWidth={1.5} />
      <h2 className="mt-4 font-display text-3xl">No brief yet, {name}.</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Your executive team is standing by. Generate your first brief now — it takes about 20
        seconds.
      </p>
      <Button
        onClick={onGenerate}
        disabled={loading}
        className="mt-6 inline-flex items-center gap-2 rounded-sm bg-gold px-6 py-3 text-sm font-medium text-gold-foreground shadow-gold-glow transition hover:opacity-90 disabled:opacity-60"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Synthesizing brief…
          </>
        ) : (
          <>Generate brief now</>
        )}
      </Button>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="mb-3 text-xs uppercase tracking-[0.2em] text-gold">{title}</p>
      <div className="text-base leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}
