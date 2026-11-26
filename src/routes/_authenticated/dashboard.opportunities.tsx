import { currentTenant, currentRole, canOperate, canReview } from "@/lib/organization-context";
import { Button } from "@/components/ui/button";
import { pageMeta } from "@/lib/page-meta";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Compass, Loader2, Radar } from "lucide-react";
import { toast } from "sonner";
import { opportunitiesQuery, executionStateQuery } from "@/lib/queries";
import { ExecutionStatus, useExecutionCooldown } from "@/components/execution-status";
import { resolveAgent } from "@/lib/agents";
import { runScout } from "@/lib/scout.functions";

export const Route = createFileRoute("/_authenticated/dashboard/opportunities")({
  head: () => pageMeta("Opportunities — 5AM CEO", "Review sourced opportunities discovered by Rhea."),
  loader: async ({ context }) => { await Promise.all([context.queryClient.ensureQueryData(opportunitiesQuery()), context.queryClient.ensureQueryData(executionStateQuery())]); },
  component: Opps,
});

function Opps() {
  const { data: opportunities } = useSuspenseQuery(opportunitiesQuery());
  const qc = useQueryClient();
  const scout = useServerFn(runScout);
  const cooldown = useExecutionCooldown("scout");

  const scoutMutation = useMutation({
    mutationFn: () => scout({ data: currentTenant() }),
    onSuccess: async (res) => {
      if (!res.success) { toast.error(res.error.message); return; }
      if (res.status === "paused") { toast.message("Rhea is paused. Enable Scout in Settings to run a sweep."); return; }
      if (res.data.updated) {
        toast.success(`Rhea saved ${res.data.inserted} new findings and refreshed ${res.data.updated} existing findings.`);
      } else if (res.data.inserted === 0) {
        toast.message("Rhea swept the web — nothing actionable surfaced.");
      } else {
        toast.success(`Rhea surfaced ${res.data.inserted} new opportunities.`);
      }
      await qc.invalidateQueries({ queryKey: ["opportunities"] });
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Scout failed");
    },
    onSettled: () => { qc.invalidateQueries({ queryKey: ["execution_state"] }); },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-border/50 pb-8">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-gold">From your AI team</p>
          <h1 className="mt-2 font-display text-4xl tracking-tight md:text-5xl">
            Opportunity Database
          </h1>
          <p className="mt-2 text-muted-foreground">
            Live signals Rhea pulls from the open web, tenders, and competitor moves.
          </p>
        </div>
        <Button variant="ghost"
          onClick={() => scoutMutation.mutate()}
          disabled={!canOperate(currentRole()) || scoutMutation.isPending || cooldown.remaining > 0}
          className="inline-flex items-center gap-2 rounded-sm border border-border bg-surface px-4 py-2 text-xs font-medium uppercase tracking-wider transition hover:border-gold hover:text-gold disabled:opacity-50"
        >
          {scoutMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Radar className="h-3.5 w-3.5" />
          )}
          {scoutMutation.isPending ? "Running…" : cooldown.remaining ? `Scout · ${cooldown.countdown}` : "Run Scout"}
        </Button>
      </header>
      <ExecutionStatus agent="scout" running={scoutMutation.isPending} />

      {scoutMutation.data && !scoutMutation.data.success && <p role="alert" className="text-sm text-destructive">{scoutMutation.data.error.message}</p>}
      {opportunities.length === 0 ? (
        <EmptyState onScout={() => scoutMutation.mutate()} loading={!canOperate(currentRole()) || scoutMutation.isPending || cooldown.remaining > 0} />
      ) : (
        <div className="overflow-x-auto rounded-sm border border-border bg-surface">
          <table className="w-full text-sm">
            <thead className="border-b border-border/60 bg-surface-elevated text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-6 py-3 font-medium">Opportunity</th>
                <th className="px-6 py-3 font-medium">Source</th>
                <th className="px-6 py-3 font-medium">Status</th>
                <th className="px-6 py-3 text-right font-medium">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {opportunities.map((o) => {
                const agent = resolveAgent(o.source_agent);
                const urlMatch = o.summary?.match(/https?:\/\/\S+/);
                const sourceUrl = o.source_url ?? urlMatch?.[0];
                const cleanSummary = o.summary?.replace(/\n*Source:\s*https?:\/\/\S+/, "");
                return (
                  <tr key={o.id} className="transition hover:bg-surface-elevated">
                    <td className="max-w-md px-6 py-4">
                      <p className="font-medium leading-snug">{o.title}</p>
                      {cleanSummary && (
                        <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                          {cleanSummary}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">Discovered {new Date(o.discovered_at).toLocaleDateString()} · Last seen {new Date(o.last_seen_at).toLocaleDateString()}</p>
                      {sourceUrl && (
                        <a
                          href={sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-block text-[10px] uppercase tracking-wider text-gold hover:underline"
                        >
                          Source ↗
                        </a>
                      )}
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {agent?.name ?? o.source_agent}
                    </td>
                    <td className="px-6 py-4 text-xs uppercase tracking-wider text-muted-foreground">
                      {o.status}
                    </td>
                    <td className="px-6 py-4 text-right font-display text-lg text-gold">
                      {Number(o.score).toFixed(0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function EmptyState({ onScout, loading }: { onScout: () => void; loading: boolean }) {
  return (
    <div className="rounded-sm border border-dashed border-border bg-surface p-12 text-center">
      <Compass className="mx-auto h-8 w-8 text-gold" strokeWidth={1.5} />
      <h2 className="mt-4 font-display text-2xl">No opportunities yet.</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Rhea can sweep the web right now, or wait for your next morning brief.
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <Button variant="ghost"
          onClick={onScout}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground transition hover:opacity-90 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radar className="h-4 w-4" />}
          Run Scout now
        </Button>
        <Link
          to="/dashboard/briefing"
          className="rounded-sm border border-border px-5 py-2.5 text-sm transition hover:border-gold hover:text-gold"
        >
          Generate brief
        </Link>
      </div>
    </div>
  );
}
