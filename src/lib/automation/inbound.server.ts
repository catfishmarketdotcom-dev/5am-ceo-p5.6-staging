import { z } from 'zod';
import { inboundTaskCreate, inboundTaskUpdate, inboundOpportunityCreate, inboundWorkflowResult } from '../n8n';
import { sha256Hex, canonicalJson } from '../automation-signing';
import type { RpcPort } from './contracts';
const schemas = {
  'tasks.create': inboundTaskCreate,
  'tasks.update': z.object({ task_id: z.string().uuid(), changes: inboundTaskUpdate }).strict(),
  'opportunities.create': inboundOpportunityCreate,
  'workflow_results.create': inboundWorkflowResult,
};
export type InboundAction = keyof typeof schemas;
/** New candidate handler, not wired into any existing /api/v1 route or scheduled sender. */
export async function handleCanonicalInbound(db: RpcPort, request: Request, action: InboundAction) {
  const token = /^Bearer (5amc_svc_\S{20,180})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return Response.json({ error: 'missing_credential' }, { status: 401 });
  const key = request.headers.get('idempotency-key');
  if (!key || !/^[\x21-\x7e]{8,200}$/.test(key)) return Response.json({ error: 'idempotency_key_required' }, { status: 400 });
  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > 32_768) return Response.json({ error: 'payload_too_large' }, { status: 413 });
    raw = JSON.parse(text);
  } catch { return Response.json({ error: 'invalid_payload' }, { status: 400 }); }
  const parsed = schemas[action].safeParse(raw);
  if (!parsed.success) return Response.json({ error: 'invalid_payload' }, { status: 400 });
  const value = parsed.data;
  const body = 'changes' in value ? { ...value.changes, task_id: value.task_id } : value;
  const { data, error } = await db.rpc('p56_inbound', { p_hash: await sha256Hex(token), p_action: action,
    p_key: key, p_fingerprint: await sha256Hex(canonicalJson(body)), p_body: body });
  if (error) return Response.json({ error: 'operation_unavailable' }, { status: 503 });
  const result = z.object({ status: z.number().int().min(200).max(599), body: z.unknown(), replayed: z.boolean().optional() }).safeParse(data);
  if (!result.success) return Response.json({ error: 'operation_unavailable' }, { status: 503 });
  return Response.json(result.data.body, { status: result.data.status,
    headers: { 'Idempotency-Replayed': String(Boolean(result.data.replayed)), 'Idempotency-Guarantee-Days': '30' } });
}
