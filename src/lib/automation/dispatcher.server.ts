import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { RpcPort } from './contracts';
import { buildEventEnvelope, type StoredEvent } from '../n8n';
import { signingConfig, signedN8nDelivery, recordSend } from './transport.server';
const claimSchema = z.array(z.object({ id:z.string().uuid(),event_id:z.string().uuid(),workflow_id:z.string().uuid(),
  organization_id:z.string().uuid(),business_id:z.string().uuid(),lease_token:z.string().uuid(),provider:z.enum(['native','n8n']) }));
/** Candidate only: deliberately NOT imported by the live job, existing APIs or manual dispatch. */
export async function dispatchCanonical(admin: SupabaseClient<Database>, apiBase: string) {
  const { data: control, error: controlError } = await admin.from('automation_control').select('dispatch_mode').maybeSingle();
  if(controlError || control?.dispatch_mode!=='canonical') return { claimed:0, note:'canonical_inactive' };
  // Native work does not depend on an optional external connector.
  const externalReady=Boolean(signingConfig() && process.env['N8N_API_KEY'] && process.env['LOVABLE_API_KEY']);
  const port=admin as unknown as RpcPort;
  const claim=await port.rpc('p56_claim',{p_generation:'canonical',p_limit:25,p_provider:externalReady ? null : 'native'});
  const parsed=claimSchema.safeParse(claim.data);
  if(claim.error || !parsed.success) throw new Error('Canonical queue unavailable.');
  for(const delivery of parsed.data) {
    if(delivery.provider==='native') {
      const r=await port.rpc('p56_native',{p_id:delivery.id,p_token:delivery.lease_token});
      if(r.error) throw new Error('Native workflow outcome unavailable.');
      continue;
    }
    const [event, workflow, state] = await Promise.all([
      admin.from('automation_events').select('*').eq('id',delivery.event_id).eq('organization_id',delivery.organization_id).eq('business_id',delivery.business_id).maybeSingle(),
      admin.from('automation_workflows').select('*').eq('id',delivery.workflow_id).maybeSingle(),
      admin.from('automation_deliveries').select('*').eq('id',delivery.id).eq('lease_token',delivery.lease_token).maybeSingle(),
    ]);
    const config=workflow.data?.provider_config as Record<string,unknown>|null;
    const liveState=state.data as unknown as {held?:boolean;status?:string;locked_until?:string}|null;
    const path=config?.['webhook_path'];
    if(event.error || workflow.error || state.error || !event.data || !workflow.data?.enabled || !liveState || liveState.held || liveState.status!=='delivering' || !liveState.locked_until || Date.parse(liveState.locked_until)<=Date.now() || typeof path!=='string') {
      await recordSend(port,delivery,{ok:false,status:null,error:'configuration_changed',keyId:''}); continue;
    }
    const w=workflow.data;
    const [business,organisation,optIn]=await Promise.all([
      admin.from('org_businesses').select('id').eq('id',delivery.business_id).eq('organization_id',delivery.organization_id).is('archived_at',null).maybeSingle(),
      admin.from('organizations').select('id').eq('id',delivery.organization_id).eq('status','active').maybeSingle(),
      w.owner_kind==='platform' ? port.rpc('p56_opted_in',{p_workflow:w.id,p_org:delivery.organization_id,p_business:delivery.business_id}) : Promise.resolve({data:true,error:null}),
    ]);
    if(business.error || organisation.error || optIn.error || !business.data || !organisation.data || !optIn.data ||
      (w.owner_kind==='organisation' && (w.organization_id!==delivery.organization_id || (w.business_id!==null && w.business_id!==delivery.business_id)))) {
      await recordSend(port,delivery,{ok:false,status:null,error:'scope_changed',keyId:''});continue;
    }
    const body=buildEventEnvelope(event.data as StoredEvent,workflow.data.workflow_key,delivery.id,apiBase);
    const result=await signedN8nDelivery({path,envelope:body,eventId:delivery.event_id,deliveryId:delivery.id});
    await recordSend(port,delivery,result);
  }
  return {claimed:parsed.data.length,note:'completed'};
}
