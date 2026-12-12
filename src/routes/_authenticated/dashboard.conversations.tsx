import { pageMeta } from "@/lib/page-meta";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, MessageSquare } from "lucide-react";
import { agentLogsQuery, orchestrationQuery } from "@/lib/queries";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { agentRegistry, executionStatusLabels, type AgentKey, type ExecutionStatus } from "@/lib/agent-registry";
import { agentById } from "@/lib/agents";
import { resolveAgent } from "@/lib/agents";

export const Route = createFileRoute("/_authenticated/dashboard/conversations")({
  head: () => pageMeta("Agent Conversations — 5AM CEO", "Review recorded actions from your AI executive team."),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(agentLogsQuery(100)), context.queryClient.ensureQueryData(orchestrationQuery())]),
  component: Convos,
});

function Convos() {
  const { data: logs } = useSuspenseQuery(agentLogsQuery(100));
  const { data: orch } = useSuspenseQuery(orchestrationQuery());

  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <header className="border-b border-border/50 pb-8">
        <p className="text-xs uppercase tracking-[0.2em] text-gold">The night shift</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight md:text-5xl">
          Agent Activity
        </h1>
        <p className="mt-2 text-muted-foreground">
          Every recorded run, hand-off and action from your AI executives. Nothing here is simulated.
        </p>
      </header>

      <Tabs defaultValue="runs">
        <TabsList>
          <TabsTrigger value="runs">Runs</TabsTrigger>
          <TabsTrigger value="messages">Agent messages</TabsTrigger>
          <TabsTrigger value="log">Activity log</TabsTrigger>
        </TabsList>
        <TabsContent value="runs" className="mt-6"><RunList runs={orch.runs} /></TabsContent>
        <TabsContent value="messages" className="mt-6"><MessageList events={orch.events} /></TabsContent>
        <TabsContent value="log" className="mt-6">
      {logs.length === 0 ? (
        <div className="rounded-sm border border-dashed border-border bg-surface p-12 text-center">
          <MessageSquare className="mx-auto h-8 w-8 text-gold" strokeWidth={1.5} />
          <h2 className="mt-4 font-display text-2xl">No agent activity yet.</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Activity is recorded as your team works on briefs and opportunities.
          </p>
          <Link
            to="/dashboard/briefing"
            className="mt-6 inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground transition hover:opacity-90"
          >
            Generate a brief
          </Link>
        </div>
      ) : (
        <ol className="space-y-4">
          {logs.map((m) => {
            const agent = resolveAgent(m.agent);
            const time = new Date(m.created_at).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });
            return (
              <li
                key={m.id}
                className="rounded-sm border border-border bg-surface p-5 transition hover:border-gold/40"
              >
                <div className="flex items-center justify-between text-xs uppercase tracking-wider text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <span className="font-medium text-foreground">
                      {agent?.name ?? m.agent}
                    </span>
                    <ArrowRight className="h-3 w-3" />
                    <span className="font-medium text-foreground">{m.action}</span>
                  </span>
                  <span>{time}</span>
                </div>
                {m.detail && <p className="mt-3 leading-relaxed">{m.detail}</p>}
              </li>
            );
          })}
        </ol>
      )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

const name = (key: string) => agentById[agentRegistry[key as AgentKey]?.role_id ?? "ceo"]?.name ?? key;
const when = (v: string) => new Date(v).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const triggerLabel: Record<string, string> = { user: "Started by you", schedule: "Scheduled", agent: "Requested by an agent", retry: "Retry" };

type ProviderUsage = { ai?: { calls?: number; input_tokens?: number | null; output_tokens?: number | null; cost_status?: string }; search?: { requests?: number; results?: number; credits?: number | null; cost_status?: string } };
type Run = { id: string; agent_key: string; trigger_type: string; status: string; output_summary: string | null; error_code: string | null; started_at: string; duration_ms: number | null; estimated_cost: number; provider_usage: ProviderUsage; parent_execution_id: string | null; retry_of: string | null };
function RunList({ runs }: { runs: Run[] }) {
  if (!runs.length) return <p className="rounded-sm border border-dashed border-border bg-surface p-8 text-center text-sm text-muted-foreground">No agent runs recorded yet. Generate a brief to start one.</p>;
  const parentAgent = (id: string | null) => runs.find(r => r.id === id)?.agent_key;
  return (
    <ol className="space-y-3">
      {runs.map(r => (
        <li key={r.id} id={`run-${r.id}`} className="rounded-sm border border-border bg-surface p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{name(r.agent_key)}</span>
            <span className={"text-xs uppercase tracking-wider " + (r.status === "failed" || r.status === "rejected" ? "text-destructive" : r.status === "success" ? "text-gold" : "text-muted-foreground")}>{executionStatusLabels[r.status as ExecutionStatus] ?? r.status}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {when(r.started_at)} · {r.parent_execution_id ? `Requested by ${name(parentAgent(r.parent_execution_id) ?? "")}` : triggerLabel[r.trigger_type] ?? r.trigger_type}
            {r.duration_ms !== null && ` · ${(r.duration_ms / 1000).toFixed(1)}s`} · est. ${Number(r.estimated_cost).toFixed(4)}
            {r.retry_of && " · retry"}{r.error_code && ` · ${r.error_code}`}
          </p>
          {(r.provider_usage?.ai?.calls || r.provider_usage?.search?.requests) ? <p className="mt-1 text-xs text-muted-foreground">
            {r.provider_usage.ai?.calls ? `AI: ${r.provider_usage.ai.calls} call${r.provider_usage.ai.calls === 1 ? "" : "s"}, ${r.provider_usage.ai.input_tokens ?? "?"} in / ${r.provider_usage.ai.output_tokens ?? "?"} out tokens, cost ${r.provider_usage.ai.cost_status === "provider_reported" ? "reported" : "unknown"}` : ""}
            {r.provider_usage.ai?.calls && r.provider_usage.search?.requests ? " · " : ""}
            {r.provider_usage.search?.requests ? `Search: ${r.provider_usage.search.requests} requests, ${r.provider_usage.search.results ?? 0} results, ${r.provider_usage.search.cost_status === "provider_reported" ? `${r.provider_usage.search.credits ?? 0} credits` : "cost unknown"}` : ""}
          </p> : null}
          {r.output_summary && <p className="mt-2">{r.output_summary}</p>}
        </li>
      ))}
    </ol>
  );
}

type Evt = { id: string; from_agent: string; to_agent: string; kind: string; payload: Record<string, string | null>; created_at: string; from_execution_id: string; to_execution_id: string | null };
const kindLabel: Record<string, string> = { request: "asked", result: "reported back to", delegation: "delegated a task to", unavailable: "is not yet available — told", failure: "reported a failure to" };
function MessageList({ events }: { events: Evt[] }) {
  if (!events.length) return <p className="rounded-sm border border-dashed border-border bg-surface p-8 text-center text-sm text-muted-foreground">No agent hand-offs recorded yet.</p>;
  return (
    <ol className="space-y-3">
      {events.map(e => (
        <li key={e.id} className="rounded-sm border border-border bg-surface p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <span><span className="text-foreground">{name(e.from_agent)}</span> {kindLabel[e.kind] ?? e.kind} <span className="text-foreground">{name(e.to_agent)}</span></span>
            <span>{when(e.created_at)}</span>
          </div>
          <p className="mt-2">{e.payload["title"] ?? e.payload["summary"] ?? e.payload["input"] ?? (e.payload["status"] ? `Status: ${e.payload["status"]}` : "")}</p>
          <p className="mt-1 text-xs"><a className="text-gold hover:underline" href={`#run-${e.from_execution_id}`}>From run</a>{e.to_execution_id && <> · <a className="text-gold hover:underline" href={`#run-${e.to_execution_id}`}>To run</a></>}</p>
        </li>
      ))}
    </ol>
  );
}
