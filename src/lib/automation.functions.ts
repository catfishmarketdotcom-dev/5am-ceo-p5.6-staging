import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { recoveryInput, type RpcPort } from './automation/contracts';
import { z } from 'zod';
const scope = z.object({ organizationId: z.string().uuid(), businessId: z.string().uuid() });
export const getRecoveryOverview = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => scope.parse(d)).handler(async ({ context, data }) => {
    // User-scoped reads: RLS, exact organisation AND business, no admin bypass.
    const [deliveries, control] = await Promise.all([
      context.supabase.from('automation_deliveries').select('*').eq('organization_id', data.organizationId).eq('business_id', data.businessId).order('created_at', { ascending: false }).limit(100),
      context.supabase.from('automation_control').select('dispatch_mode').maybeSingle(),
    ]);
    if (deliveries.error || control.error) throw new Error('Recovery history unavailable.');
    const ids = deliveries.data.map(d => d.id);
    if (!ids.length) return { mode: control.data?.dispatch_mode ?? 'legacy', deliveries: deliveries.data, attempts: [], audit: [] };
    const [attempts, audit] = await Promise.all([
      context.supabase.from('automation_delivery_attempts').select('*').eq('organization_id',data.organizationId).in('delivery_id',ids).order('attempted_at',{ascending:false}).limit(300),
      context.supabase.from('automation_recovery_audit').select('*').eq('organization_id',data.organizationId).in('delivery_id',ids).order('created_at',{ascending:false}).limit(100),
    ]);
    if (attempts.error || audit.error) throw new Error('Recovery history unavailable.');
    return { mode: control.data?.dispatch_mode ?? 'legacy', deliveries: deliveries.data, attempts: attempts.data, audit: audit.data };
  });
export const recoverDelivery = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => recoveryInput.parse(d)).handler(async ({ context, data }) => {
    const { data: control } = await context.supabase.from('automation_control').select('dispatch_mode').maybeSingle();
    if (control?.dispatch_mode !== 'canonical') throw new Error('Cutover is on hold. No delivery was changed.');
    const port = context.supabase as unknown as RpcPort;
    const r = await port.rpc('p56_recover', { p_id: data.id, p_org: data.organizationId, p_business: data.businessId,
      p_action: data.action, p_note: data.note, p_evidence: data.evidence ?? null });
    if (r.error) throw new Error('Recovery was rejected. Check your access, reason and receiver evidence.');
    return { outcome: String(r.data) };
  });
