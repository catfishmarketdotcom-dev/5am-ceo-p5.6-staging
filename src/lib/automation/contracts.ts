import { z } from 'zod';
export const IN_FLIGHT_TIMEOUT_SECONDS = 600;
export const IDEMPOTENCY_DAYS = 30;
export const recoveryInput = z.object({
  id: z.string().uuid(), organizationId: z.string().uuid(), businessId: z.string().uuid(),
  action: z.enum(['replay', 'dismiss', 'confirm']), note: z.string().trim().min(8).max(500),
  evidence: z.string().trim().min(8).max(1500).optional(),
});
export type RpcPort = { rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
export function recoveryAllowed(mode: string, status: string, held: boolean, evidence: string) {
  return mode === 'canonical' && (['failed', 'dead', 'queued'].includes(status) || (status === 'delivering' && held))
    && (!held || evidence.trim().length >= 8);
}
