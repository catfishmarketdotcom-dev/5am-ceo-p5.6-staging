import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Check, Ban } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { getRecoveryOverview, recoverDelivery } from '@/lib/automation.functions';
import { recoveryAllowed } from '@/lib/automation/contracts';
import { currentTenant, tenantKey } from '@/lib/organization-context';
export function AutomationRecovery() {
  const tenant = currentTenant();
  const businessId = tenant.businessId;
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [evidence, setEvidence] = useState('');
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['automation-recovery', ...tenantKey()], enabled: Boolean(businessId),
    queryFn: () => { if (!businessId) throw new Error('Select a business.'); return getRecoveryOverview({ data: { organizationId: tenant.organizationId, businessId } }); } });
  if (!businessId) return <p className="text-sm text-muted-foreground">Select a business.</p>;
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading delivery history…</p>;
  if (q.error || !q.data) return <p className="text-sm text-destructive">Recovery history unavailable.</p>;
  const data = q.data;
  const delivery = data.deliveries.find(d => d.id === selected);
  // The additive hold columns are intentionally not live yet; no controls become active in legacy mode.
  const held = Boolean(delivery && (delivery as unknown as { held?: boolean }).held);
  async function recover(action: 'replay' | 'dismiss' | 'confirm') {
    if (!delivery || !businessId) return;
    setBusy(true);
    try {
      const r = await recoverDelivery({ data: { id: delivery.id, organizationId: tenant.organizationId, businessId, action, note, ...(evidence.trim() ? { evidence } : {}) } });
      toast.success(r.outcome.replaceAll('_', ' ')); await qc.invalidateQueries({ queryKey: ['automation-recovery'] });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Recovery failed.'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl">Delivery recovery</h2>
      <Badge variant="secondary">{data.mode === 'canonical' ? 'Canonical' : 'Cutover on hold'}</Badge></div>
    {data.deliveries.length === 0 ? <p className="border-y border-border py-8 text-sm text-muted-foreground">No canonical deliveries. Historical deliveries remain in the legacy queue.</p> :
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Delivery</th><th className="p-2">Status</th><th className="p-2">Attempts</th><th className="p-2">Latest error</th><th /></tr></thead>
        <tbody>{data.deliveries.map(d => <tr key={d.id} className="border-t border-border"><td className="p-2 font-mono text-xs">{d.id}</td><td className="p-2">{d.status}</td><td className="p-2">{d.attempt_count}</td><td className="p-2">{d.last_error ?? '—'}</td><td className="p-2"><Button variant="outline" size="sm" onClick={() => { setSelected(d.id); setNote(''); setEvidence(''); }}>Review</Button></td></tr>)}</tbody></table></div>}
    {delivery && <div className="space-y-3 border-t border-border pt-4">
      <h3 className="font-medium">{delivery.id}</h3>
      <Input aria-label="Recovery reason" value={note} onChange={e => setNote(e.target.value)} placeholder="Recovery reason" maxLength={500} />
      <Input aria-label="Receiver evidence" value={evidence} onChange={e => setEvidence(e.target.value)} placeholder="Receiver confirmation or disposition evidence" maxLength={1500} />
      <div className="flex flex-wrap gap-2">{(['replay','confirm','dismiss'] as const).map(action => <Button key={action} variant="outline" disabled={busy || note.trim().length < 8 || !recoveryAllowed(data.mode, delivery.status, held, evidence) || (action === 'confirm' && evidence.trim().length < 8)} onClick={() => recover(action)}>
        {action === 'replay' ? <RotateCcw className="size-4" /> : action === 'confirm' ? <Check className="size-4" /> : <Ban className="size-4" />}{action === 'replay' ? 'Replay' : action === 'confirm' ? 'Confirm received' : 'Dismiss'}</Button>)}</div>
      <h4 className="text-sm font-medium">Attempt history</h4>{data.attempts.filter(a => a.delivery_id === delivery.id).map(a => <p key={a.id} className="text-xs text-muted-foreground">#{a.attempt_number} · {a.outcome} · {a.http_status ?? 'No response'} · {a.attempted_at}</p>)}
      <h4 className="text-sm font-medium">Recovery audit</h4>{data.audit.filter(a => a.delivery_id === delivery.id).map(a => <p key={a.id} className="text-xs text-muted-foreground">{a.action} · {a.note} · {a.created_at}</p>)}
    </div>}
  </section>;
}
