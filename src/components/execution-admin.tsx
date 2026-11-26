import { currentTenant } from "@/lib/organization-context";
import { useState } from "react";
import { useSuspenseQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Save, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { agents, type AgentRole } from "@/lib/agents";
import { executionStateQuery } from "@/lib/queries";
import { administerExecution } from "@/lib/execution-control.functions";

export function ExecutionAdmin() {
  const { data } = useSuspenseQuery(executionStateQuery());
  const [agent, setAgent] = useState<AgentRole>("scout");
  const [seconds, setSeconds] = useState(900);
  const [reason, setReason] = useState("");
  const call = useServerFn(administerExecution);
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: (reset: boolean) => {
      if (!data.businessId) throw new Error("No business selected.");
      return call({ data: { ...currentTenant(), businessId: data.businessId, agent, seconds: reset ? null : seconds, reset, reason } });
    },
    onSuccess: () => { toast.success("Execution control updated"); qc.invalidateQueries({ queryKey: ["execution_state"] }); },
    onError: e => toast.error(e instanceof Error ? e.message : "Update failed"),
  });
  if (!data.isAdmin || !data.businessId) return null;
  const current = data.policies.find(p => p.agent_key === agent)?.cooldown_seconds ?? 900;
  return <section className="space-y-4 border-t border-border pt-6">
    <h2 className="font-display text-2xl">Execution administration</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-2 text-sm">Agent
        <Select value={agent} onValueChange={value => { const selected = agents.find(a => a.id === value); if (selected) { setAgent(selected.id); setSeconds(data.policies.find(p => p.agent_key === value)?.cooldown_seconds ?? 900); } }}>
          <SelectTrigger aria-label="Cooldown agent"><SelectValue /></SelectTrigger>
          <SelectContent>{agents.map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
        </Select>
      </label>
      <label className="space-y-2 text-sm">Cooldown seconds · current {current}
        <input aria-label="Cooldown seconds" type="number" min={1} max={86400} value={seconds} onChange={e => setSeconds(Number(e.target.value))} className="w-full rounded-sm border border-border bg-background px-3 py-2" />
      </label>
    </div>
    <label className="block space-y-2 text-sm">Audit reason
      <input aria-label="Audit reason" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} className="w-full rounded-sm border border-border bg-background px-3 py-2" />
    </label>
    <div className="flex flex-wrap gap-3">
      <Button variant="outline" disabled={mutation.isPending || reason.trim().length < 5} onClick={() => mutation.mutate(false)}><Save />Save duration</Button>
      <Button variant="outline" disabled={mutation.isPending || reason.trim().length < 5} onClick={() => { if (confirm("Allow this business to start the agent again now?")) mutation.mutate(true); }}><RotateCcw />Override cooldown</Button>
    </div>
  </section>;
}