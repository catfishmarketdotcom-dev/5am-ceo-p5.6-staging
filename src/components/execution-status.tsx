import { useEffect, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { executionStateQuery } from "@/lib/queries";
import type { AgentRole } from "@/lib/agents";

export function useExecutionCooldown(agent: AgentRole) {
  const { data, dataUpdatedAt } = useSuspenseQuery(executionStateQuery());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const limit = data.limits.find(l => l.agent_key === agent);
  // Offset browser clock against the authoritative response; reloads read the saved deadline.
  const serverNow = Date.parse(data.serverNow) + Math.max(0, now - dataUpdatedAt);
  const remaining = limit?.next_allowed_at ? Math.max(0, Math.ceil((Date.parse(limit.next_allowed_at) - serverNow) / 1000)) : 0;
  return { remaining, countdown: `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`, lastStartedAt: limit?.last_started_at ?? null };
}

export function ExecutionStatus({ agent, running }: { agent: AgentRole; running: boolean }) {
  const { remaining, countdown, lastStartedAt } = useExecutionCooldown(agent);
  return <p role="status" className="text-xs text-muted-foreground">
    {running ? "Running" : remaining ? `Cooldown · ${countdown}` : "Available"}
    {lastStartedAt && <span> · Last start {new Date(lastStartedAt).toLocaleString()}</span>}
  </p>;
}