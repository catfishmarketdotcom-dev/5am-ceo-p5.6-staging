import { pageMeta } from "@/lib/page-meta";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CheckCircle2, Pencil, Loader2, Trash2, Plus } from "lucide-react";
import { tasksQuery } from "@/lib/queries";
import { resolveAgent, agents, agentById } from "@/lib/agents";
import { agentRegistry, type AgentKey } from "@/lib/agent-registry";
import { saveOrganizationRecord, deleteOrganizationRecord } from "@/lib/organization-records";
import { currentRole, currentUserId, canOperate, canReview, canEditTask } from "@/lib/organization-context";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { taskStatuses, taskStatusSchema, taskStatusLabels } from "@/lib/reliability";

export const Route = createFileRoute("/_authenticated/dashboard/tasks")({
  head: () => pageMeta("Tasks — 5AM CEO", "Manage executive assignments, priorities, and deadlines."),
  loader: ({ context }) => context.queryClient.ensureQueryData(tasksQuery()),
  component: Tasks,
});

type TaskRow = Tables<"tasks">;

function Tasks() {
  const { data: tasks } = useSuspenseQuery(tasksQuery());
  const qc = useQueryClient();
  const [editing, setEditing] = useState<TaskRow | "new" | null>(null);
  const [updating, setUpdating] = useState<string | null>(null);

  async function setStatus(id: string, value: string) {
    const parsed = taskStatusSchema.safeParse(value);
    if (!parsed.success) return toast.error("Unsupported task status");
    setUpdating(id);
    let error: unknown = null;
    try { await saveOrganizationRecord("tasks", { status: parsed.data }, id); } catch (e) { error = e; }
    setUpdating(null);
    if (error) return toast.error(error instanceof Error ? error.message : "Change denied");
    qc.invalidateQueries({ queryKey: ["tasks"] });
  }

  async function remove(id: string) {
    if (!confirm("Delete this task?")) return;
    let error: unknown = null;
    try { await deleteOrganizationRecord("tasks", id); } catch (e) { error = e; }
    if (error) return toast.error(error instanceof Error ? error.message : "Change denied");
    toast.success("Task deleted");
    qc.invalidateQueries({ queryKey: ["tasks"] });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/50 pb-8">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-gold">Decisions only you can make</p>
          <h1 className="mt-2 font-display text-4xl tracking-tight md:text-5xl">Tasks</h1>
        </div>
        <Button variant="outline"
          disabled={!canReview(currentRole())}
          onClick={() => setEditing("new")}
          className="inline-flex items-center gap-2 rounded-sm border border-gold/60 bg-gold/10 px-4 py-2 text-sm font-medium text-gold transition hover:bg-gold/20"
        >
          <Plus className="h-4 w-4" /> New task
        </Button>
      </header>

      {tasks.length === 0 ? (
        <div className="rounded-sm border border-dashed border-border bg-surface p-12 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-gold" strokeWidth={1.5} />
          <h2 className="mt-4 font-display text-2xl">No tasks yet.</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Tasks appear when your team surfaces decisions in your morning brief.
          </p>
          <Link
            to="/dashboard/briefing"
            className="mt-6 inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground transition hover:opacity-90"
          >
            Generate a brief
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {tasks.map((t) => {
            const owner = resolveAgent(t.agent);
            const done = t.status === "done";
            return (
              <li
                key={t.id}
                className="flex flex-wrap items-center gap-4 rounded-sm border border-border bg-surface px-5 py-4 transition hover:bg-surface-elevated"
              >
                <Button variant="ghost" size="icon"
                  disabled={updating === t.id || !canEditTask(currentRole(), currentUserId(), t)}
                  onClick={() => setStatus(t.id, done ? "pending" : "done")}
                  aria-label={done ? "Mark pending" : "Mark done"}
                  className={
                    "grid h-5 w-5 place-items-center rounded-sm border " +
                    (done ? "border-gold bg-gold/20 text-gold" : "border-border")
                  }
                >
                  {done && <CheckCircle2 className="h-3.5 w-3.5" />}
                </Button>
                <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] md:basis-0">
                  <p className={"font-medium " + (done ? "text-muted-foreground line-through" : "")}>
                    {t.title}
                  </p>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    {t.due_date ? `Due ${t.due_date}` : "No due date"} · P{t.priority} ·{" "}
                    {owner?.name ?? t.agent ?? "Team"}
                    {t.delegated_by_agent && t.delegated_to_agent && <> · delegated by {agentById[agentRegistry[t.delegated_by_agent as AgentKey]?.role_id ?? "ceo"]?.name} → {agentById[agentRegistry[t.delegated_to_agent as AgentKey]?.role_id ?? "ceo"]?.name}</>}
                  </p>
                  {t.detail && (
                    <p className="mt-1 text-sm text-muted-foreground line-clamp-2">{t.detail}</p>
                  )}
                </div>
                <Select value={t.status} disabled={updating === t.id || !canEditTask(currentRole(), currentUserId(), t)} onValueChange={value => setStatus(t.id, value)}>
                  <SelectTrigger aria-label={`Status for ${t.title}`} className="w-36"><SelectValue /></SelectTrigger>
                  <SelectContent>{taskStatuses.map(status => <SelectItem key={status} value={status}>{taskStatusLabels[status]}</SelectItem>)}</SelectContent>
                </Select>
                <Button variant="outline" size="icon"
                  disabled={!canEditTask(currentRole(), currentUserId(), t)}
                  onClick={() => setEditing(t)}
                  className="rounded-sm border border-border p-2 text-muted-foreground transition hover:border-gold hover:text-gold"
                  aria-label="Edit task"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button variant="outline" size="icon"
                  disabled={!canOperate(currentRole())}
                  onClick={() => remove(t.id)}
                  className="rounded-sm border border-border p-2 text-muted-foreground transition hover:border-[var(--destructive)] hover:text-[var(--destructive)]"
                  aria-label="Delete task"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <TaskEditor
          task={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            qc.invalidateQueries({ queryKey: ["tasks"] });
          }}
        />
      )}
    </div>
  );
}

function TaskEditor({
  task,
  onClose,
  onSaved,
}: {
  task: TaskRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [detail, setDetail] = useState(task?.detail ?? "");
  const [agent, setAgent] = useState(task?.agent ?? "ceo");
  const [priority, setPriority] = useState<number>(task?.priority ?? 3);
  const [status, setStatus] = useState<string>(task?.status ?? "pending");
  const [dueDate, setDueDate] = useState<string>(task?.due_date ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save() {
    if (!title.trim()) return toast.error("Title required");
    const parsedStatus = taskStatusSchema.safeParse(status);
    if (!parsedStatus.success) return toast.error("Unsupported task status");
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        detail: detail || null,
        agent,
        priority,
        status: parsedStatus.data,
        due_date: dueDate || null,
      };
      await saveOrganizationRecord("tasks", payload, task?.id);
      toast.success(task ? "Task updated" : "Task created");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg space-y-4 rounded-sm border border-border bg-surface p-6 shadow-2xl"
      >
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-gold">
            {task ? "Edit task" : "New task"}
          </p>
          <h2 className="mt-1 font-display text-2xl">
            {task ? "Update the details" : "Add a decision"}
          </h2>
        </div>

        <Field label="Title">
          <input
            aria-label="Task title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
            className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
          />
        </Field>
        <Field label="Detail">
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            rows={3}
            className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Owner">
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value)}
              className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Due date">
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
            />
          </Field>
          <Field label="Priority (1=high, 5=low)">
            <input
              type="number"
              min={1}
              max={5}
              value={priority}
              onChange={(e) =>
                setPriority(Math.max(1, Math.min(5, Number(e.target.value) || 3)))
              }
              className="w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-gold/60"
            />
          </Field>
          <Field label="Status">
            <Select
              value={status}
              onValueChange={setStatus}
            >
              <SelectTrigger aria-label="Task status"><SelectValue /></SelectTrigger>
              <SelectContent>{taskStatuses.map(value => <SelectItem key={value} value={value}>{taskStatusLabels[value]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline"
            onClick={onClose}
            className="rounded-sm border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground"
          >
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-sm bg-gold px-4 py-2 text-sm font-medium text-gold-foreground transition hover:opacity-90 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save task
          </Button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}
