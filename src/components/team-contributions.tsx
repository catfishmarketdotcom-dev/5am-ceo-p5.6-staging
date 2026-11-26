import { useQuery } from "@tanstack/react-query";
import { orchestrationQuery } from "@/lib/queries";
import { agentKeys, agentRegistry, executionStatusLabels, type ExecutionStatus } from "@/lib/agent-registry";
import { agentById } from "@/lib/agents";

/** Shows what each agent actually did for this brief's run, as recorded by the orchestrator. */
export function TeamContributions({ briefId }: { briefId: string }) {
  const { data } = useQuery(orchestrationQuery());
  const avery = data?.runs.find(r => r.agent_key === "avery" && r.brief_id === briefId);
  if (!avery) return <p className="text-sm text-muted-foreground">No orchestrated run is recorded for this brief (it was created before run tracking began).</p>;
  const children = data?.runs.filter(r => r.parent_execution_id === avery.id) ?? [];
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {agentKeys.map(key => {
        const run = key === "avery" ? avery : children.find(r => r.agent_key === key);
        const agent = agentById[agentRegistry[key].role_id];
        const status = (run?.status ?? "unavailable") as ExecutionStatus;
        const tone = status === "success" || status === "no_results" ? "text-gold" : status === "failed" || status === "rejected" ? "text-destructive" : "text-muted-foreground";
        return (
          <li key={key} className="flex items-center justify-between rounded-sm border border-border px-3 py-2 text-sm">
            <span>{agent.name} <span className="text-muted-foreground">· {agent.title}</span></span>
            <span className={`text-xs uppercase tracking-wider ${tone}`}>{run ? executionStatusLabels[status] : "Not run"}</span>
          </li>
        );
      })}
    </ul>
  );
}
