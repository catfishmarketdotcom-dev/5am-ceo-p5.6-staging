import { signDelivery, canonicalJson } from '../automation-signing';
import type { RpcPort } from './contracts';
export type SigningConfig = { keyId: string; secret: string };
export type SendResult = { ok: boolean; status: number | null; error: string | null; keyId: string };
/** Config is read per request; no key is returned to the browser. No sender imports this during HOLD. */
export function signingConfig(): SigningConfig | null {
  const active = process.env['AUTOMATION_SIGNING_ACTIVE_KEY'];
  const raw = process.env['AUTOMATION_SIGNING_KEYS'];
  if (!active || !raw || !/^[A-Za-z0-9_.-]{1,64}$/.test(active)) return null;
  try {
    const keys: unknown = JSON.parse(raw);
    if (!keys || typeof keys !== 'object' || !Object.hasOwn(keys, active)) return null;
    const secret = (keys as Record<string, unknown>)[active];
    return typeof secret === 'string' && secret.length >= 32 ? { keyId: active, secret } : null;
  } catch { return null; }
}
/** Endpoint comes from server-owned connector configuration, never event/customer input. */
export async function sendSigned(input: {
  url: string; body: unknown; eventId: string; deliveryId: string; signing: SigningConfig;
  headers?: Record<string, string>; timeoutMs?: number;
}, transport: typeof fetch = fetch): Promise<SendResult> {
  const body = canonicalJson(input.body);
  const headers = await signDelivery({ body, eventId: input.eventId, deliveryId: input.deliveryId,
    keyId: input.signing.keyId, secret: input.signing.secret });
  try {
    const response = await transport(input.url, { method: 'POST', body, redirect: 'manual',
      signal: AbortSignal.timeout(Math.min(30_000, Math.max(1000, input.timeoutMs ?? 10_000))),
      headers: { ...input.headers, ...headers, 'Content-Type': 'application/json', 'Idempotency-Key': input.deliveryId } });
    // Never read or persist provider response bodies, which may include credentials or personal data.
    return { ok: response.status >= 200 && response.status < 300, status: response.status,
      error: response.ok ? null : 'receiver_rejected', keyId: input.signing.keyId };
  } catch {
    // Network errors/timeouts are ambiguous, not retry-safe failures.
    return { ok: false, status: null, error: 'outcome_unknown', keyId: input.signing.keyId };
  }
}
export async function signedN8nDelivery(input: { path: string; envelope: unknown; eventId: string; deliveryId: string }): Promise<SendResult> {
  const config = signingConfig();
  const lovableKey = process.env['LOVABLE_API_KEY'];
  const connectionKey = process.env['N8N_API_KEY'];
  if (!config || !lovableKey || !connectionKey || !/^[A-Za-z0-9/_-]{1,120}$/.test(input.path))
    return { ok: false, status: null, error: 'configuration_missing', keyId: config?.keyId ?? '' };
  return sendSigned({ url: `https://connector-gateway.lovable.dev/n8n/webhook/${input.path.replace(/^\/+/, '')}`,
    body: input.envelope, eventId: input.eventId, deliveryId: input.deliveryId, signing: config,
    headers: { Authorization: `Bearer ${lovableKey}`, 'X-Connection-Api-Key': connectionKey } });
}
/** Only an isolated test or the future activated dispatcher supplies this port. */
export async function recordSend(db: RpcPort, delivery: { id: string; lease_token: string }, result: SendResult) {
  if (result.error === 'outcome_unknown') {
    // An immediate hold avoids waiting ten minutes; same token, explicit unknown result.
    const r = await db.rpc('p56_hold_unknown', { p_id: delivery.id, p_token: delivery.lease_token });
    if (r.error) throw new Error('Delivery hold could not be recorded.');
    return r.data;
  }
  const r = await db.rpc('p56_finish', { p_id: delivery.id, p_token: delivery.lease_token, p_ok: result.ok,
    p_http: result.status, p_error: result.error, p_key_id: result.keyId });
  if (r.error) throw new Error('Delivery outcome could not be recorded.');
  return r.data;
}
