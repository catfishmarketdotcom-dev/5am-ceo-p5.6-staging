import { currentTenant, currentRole, canOperate, canReview } from "@/lib/organization-context";
import { Button } from "@/components/ui/button";
import { pageMeta } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  Inbox,
  RefreshCw,
  Copy,
  Check,
  X,
  Sparkles,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { saveOrganizationRecord } from "@/lib/organization-records";
import { mentionsQuery, executionStateQuery } from "@/lib/queries";
import { ExecutionStatus, useExecutionCooldown } from "@/components/execution-status";
import { runSocialSweep, regenerateReply } from "@/lib/social.functions";
import type { Database } from "@/integrations/supabase/types";

type Mention = Database["public"]["Tables"]["mentions"]["Row"];




const TABS = [
  { key: "new", label: "New" },
  { key: "hot", label: "Hot" },
  { key: "negative", label: "Needs care" },
  { key: "replied", label: "Replied" },
  { key: "dismissed", label: "Dismissed" },
  { key: "all", label: "All" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export const Route = createFileRoute("/_authenticated/dashboard/inbox")({
  head: () => pageMeta("Social Inbox — 5AM CEO", "Nova’s real social mentions, sentiment, and reply drafts."),
  loader: async ({ context }) => { await Promise.all([context.queryClient.ensureQueryData(mentionsQuery()), context.queryClient.ensureQueryData(executionStateQuery())]); },
  component: InboxPage,
});

function InboxPage() {
  const qc = useQueryClient();
  const { data: mentions } = useSuspenseQuery(mentionsQuery());
  const [tab, setTab] = useState<TabKey>("new");
  const [openId, setOpenId] = useState<string | null>(null);

  const sweepFn = useServerFn(runSocialSweep);
  const cooldown = useExecutionCooldown("social");
  const sweep = useMutation({
    mutationFn: () => sweepFn({ data: currentTenant() }),
    onSuccess: (r) => {
      if (!r.success) { toast.error(r.error.message); return; }
      if (r.status === "paused") { toast.message("Nova is paused. Enable Social Intelligence in Settings to run a sweep."); return; }
      toast.success(
        r.data.inserted ? `Nova surfaced ${r.data.inserted} new mentions.` : "Nothing new right now.",
      );
      qc.invalidateQueries({ queryKey: ["mentions"] });
      qc.invalidateQueries({ queryKey: ["agent_logs"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Sweep failed"),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["execution_state"] }); },
  });

  const filtered = useMemo(() => {
    switch (tab) {
      case "new":
        return mentions.filter((m) => m.status === "new");
      case "hot":
        return mentions.filter(
          (m) =>
            m.status === "new" &&
            ((m.score ?? 0) >= 70 ||
              m.intent === "purchase" ||
              m.intent === "recommendation_request"),
        );
      case "negative":
        return mentions.filter(
          (m) =>
            m.status === "new" &&
            (m.sentiment === "negative" ||
              m.sentiment === "angry" ||
              m.intent === "complaint"),
        );
      case "replied":
        return mentions.filter((m) => m.status === "replied");
      case "dismissed":
        return mentions.filter((m) => m.status === "dismissed");
      default:
        return mentions;
    }
  }, [mentions, tab]);

  const open = openId ? mentions.find((m) => m.id === openId) ?? null : null;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-col gap-4 border-b border-border/50 pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-gold">Nova · Social CEO</p>
          <h1 className="mt-2 font-display text-4xl tracking-tight md:text-5xl">
            Social Inbox
          </h1>
          <p className="mt-2 text-muted-foreground">
            Every mention across Reddit, X, and the open web — scored, sorted, replies drafted.
          </p>
        </div>
        <Button variant="ghost"
          type="button"
          onClick={() => sweep.mutate()}
          disabled={!canOperate(currentRole()) || sweep.isPending || cooldown.remaining > 0}
          className="inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground transition hover:opacity-90 disabled:opacity-50"
        >
          {sweep.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          {sweep.isPending ? "Sweeping…" : cooldown.remaining ? `Sweep · ${cooldown.countdown}` : "Run sweep"}
        </Button>
      </header>
      <ExecutionStatus agent="social" running={sweep.isPending} />

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const count =
            t.key === "new"
              ? mentions.filter((m) => m.status === "new").length
              : t.key === "hot"
                ? mentions.filter(
                    (m) =>
                      m.status === "new" &&
                      ((m.score ?? 0) >= 70 ||
                        m.intent === "purchase" ||
                        m.intent === "recommendation_request"),
                  ).length
                : t.key === "negative"
                  ? mentions.filter(
                      (m) =>
                        m.status === "new" &&
                        (m.sentiment === "negative" ||
                          m.sentiment === "angry" ||
                          m.intent === "complaint"),
                    ).length
                  : null;
          const active = tab === t.key;
          return (
            <Button variant="ghost"
              key={t.key}
              onClick={() => setTab(t.key)}
              className={
                "rounded-full border px-3 py-1.5 text-xs transition " +
                (active
                  ? "border-gold/60 bg-gold/10 text-gold"
                  : "border-border bg-background text-muted-foreground hover:text-foreground")
              }
            >
              {t.label}
              {count !== null && count > 0 && (
                <span className="ml-1.5 text-muted-foreground">· {count}</span>
              )}
            </Button>
          );
        })}
      </div>

      {sweep.data && !sweep.data.success && <p role="alert" className="text-sm text-destructive">{sweep.data.error.message}</p>}
      {filtered.length === 0 ? (
        <EmptyState onSweep={() => sweep.mutate()} pending={!canOperate(currentRole()) || sweep.isPending || cooldown.remaining > 0} />
      ) : (
        <ul className="space-y-2">
          {filtered.map((m) => (
            <MentionRow key={m.id} m={m} onOpen={() => setOpenId(m.id)} />
          ))}
        </ul>
      )}

      {open && <MentionDrawer mention={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function EmptyState({ onSweep, pending }: { onSweep: () => void; pending: boolean }) {
  return (
    <div className="rounded-sm border border-dashed border-border bg-surface p-12 text-center">
      <Inbox className="mx-auto h-8 w-8 text-gold" strokeWidth={1.5} />
      <h2 className="mt-4 font-display text-2xl">Inbox zero.</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Add keywords in Settings, then run a sweep. Nova listens across Reddit, X, and the open
        web for anyone talking about you, your competitors, or your category.
      </p>
      <Button variant="ghost"
        type="button"
        onClick={onSweep}
        disabled={pending}
        className="mt-6 inline-flex items-center gap-2 rounded-sm bg-gold px-5 py-2.5 text-sm font-medium text-gold-foreground transition hover:opacity-90 disabled:opacity-50"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        Run sweep now
      </Button>
    </div>
  );
}

const SENTIMENT_COLORS: Record<string, string> = {
  positive: "text-emerald-400",
  excited: "text-emerald-400",
  neutral: "text-muted-foreground",
  confused: "text-amber-400",
  negative: "text-rose-400",
  angry: "text-rose-500",
};

function MentionRow({ m, onOpen }: { m: Mention; onOpen: () => void }) {
  return (
    <li>
      <Button variant="ghost"
        onClick={onOpen}
        className="flex w-full items-start gap-4 rounded-sm border border-border bg-surface p-4 text-left transition hover:border-gold/40"
      >
        <div className="flex w-16 shrink-0 flex-col items-center gap-1 border-r border-border/50 pr-4">
          <span className="font-display text-2xl leading-none text-gold">
            {m.score ?? 0}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
            score
          </span>
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <span className="font-medium text-foreground">{m.platform}</span>
            {m.matched_keyword && <span>· {m.matched_keyword}</span>}
            {m.author && <span>· {m.author}</span>}
            <span className={"ml-auto " + (SENTIMENT_COLORS[m.sentiment ?? "neutral"] ?? "")}>
              {m.sentiment}
            </span>
            <span className="text-muted-foreground">· {m.intent}</span>
          </div>
          <p className="line-clamp-2 text-sm">
            {m.summary || m.title || m.snippet}
          </p>
        </div>
      </Button>
    </li>
  );
}

function MentionDrawer({ mention, onClose }: { mention: Mention; onClose: () => void }) {
  const qc = useQueryClient();
  const [replyDraft, setReplyDraft] = useState(mention.suggested_reply ?? "");
  const [tone, setTone] = useState("warm, professional");
  const [copying, setCopying] = useState(false);

  const regenFn = useServerFn(regenerateReply);
  const regen = useMutation({
    mutationFn: () => regenFn({ data: { ...currentTenant(), mentionId: mention.id, tone } }),
    onSuccess: (r) => {
      if (!r.success) { toast.error(r.error.message); return; }
      if (r.status === "paused") { toast.message("Nova is paused. Enable Social Intelligence in Settings to generate replies."); return; }
      setReplyDraft(r.data.suggested_reply);
      qc.invalidateQueries({ queryKey: ["mentions"] });
      toast.success("New draft ready");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Retry failed"),
  });

  async function setStatus(status: "replied" | "dismissed" | "new") {
    try { await saveOrganizationRecord("mentions", { status }, mention.id); }
    catch (e) { return toast.error(e instanceof Error ? e.message : "Status could not be saved."); }
    qc.invalidateQueries({ queryKey: ["mentions"] });
    toast.success(`Marked ${status}`);
    if (status !== "new") onClose();
  }

  async function copyReply() {
    setCopying(true);
    try {
      await navigator.clipboard.writeText(replyDraft);
      toast.success("Copied");
    } catch {
      toast.error("Copy failed");
    } finally {
      setTimeout(() => setCopying(false), 800);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-background/70 backdrop-blur-sm">
      <Button variant="ghost"
        aria-label="Close"
        onClick={onClose}
        className="flex-1"
      />
      <aside className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-border bg-background p-6">
        <div className="flex items-center justify-between">
          <p className="text-xs uppercase tracking-[0.2em] text-gold">
            {mention.platform} · {mention.matched_keyword}
          </p>
          <Button variant="ghost"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-sm text-muted-foreground hover:bg-surface hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="mt-4 space-y-1">
          {mention.title && (
            <h2 className="font-display text-2xl leading-tight">{mention.title}</h2>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {mention.author && <span>{mention.author}</span>}
            <span className={SENTIMENT_COLORS[mention.sentiment ?? "neutral"] ?? ""}>
              · {mention.sentiment}
            </span>
            <span>· intent: {mention.intent}</span>
            <span>· urgency {mention.urgency}</span>
            <span>· score {mention.score}</span>
          </div>
        </div>

        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
          {mention.snippet}
        </p>
        <a
          href={mention.external_url}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 text-xs text-gold hover:underline"
        >
          <ExternalLink className="h-3 w-3" /> Open original
        </a>

        {mention.summary && (
          <div className="mt-6 rounded-sm border border-border bg-surface p-4">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Nova read
            </p>
            <p className="mt-1 text-sm">{mention.summary}</p>
          </div>
        )}

        <div className="mt-6 flex-1">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Suggested reply
            </p>
            <div className="flex items-center gap-2">
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="rounded-sm border border-border bg-background px-2 py-1 text-xs outline-none"
              >
                <option>warm, professional</option>
                <option>friendly, casual</option>
                <option>concise, direct</option>
                <option>empathetic</option>
                <option>witty</option>
                <option>formal</option>
              </select>
              <Button variant="ghost"
                onClick={() => regen.mutate()}
                disabled={!canOperate(currentRole()) || regen.isPending}
                className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
              >
                {regen.isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                Regenerate
              </Button>
            </div>
          </div>
          <textarea
            value={replyDraft}
            onChange={(e) => setReplyDraft(e.target.value)}
            rows={6}
            placeholder="Draft your reply…"
            className="mt-2 w-full rounded-sm border border-border bg-surface p-3 text-sm outline-none focus:border-gold/60"
          />
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border/50 pt-4">
          <Button variant="ghost"
            onClick={copyReply}
            disabled={!replyDraft}
            className="inline-flex items-center gap-1.5 rounded-sm bg-gold px-4 py-2 text-sm font-medium text-gold-foreground hover:opacity-90 disabled:opacity-50"
          >
            {copying ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            Copy reply
          </Button>
          <Button variant="ghost"
            disabled={!canReview(currentRole())}
            onClick={() => setStatus("replied")}
            className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-4 py-2 text-sm hover:border-gold/40"
          >
            <Check className="h-4 w-4" /> Mark replied
          </Button>
          <Button variant="ghost"
            disabled={!canReview(currentRole())}
            onClick={() => setStatus("dismissed")}
            className="ml-auto inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-4 py-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" /> Dismiss
          </Button>
        </div>
      </aside>
    </div>
  );
}
