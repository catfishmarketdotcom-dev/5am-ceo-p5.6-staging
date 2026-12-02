import { test, expect } from 'bun:test';
import { assertTarget, networkGuard, STAGING_REF } from './safety';
test('harness refuses production and requires explicit staging opt-in', () => {
  expect(() => assertTarget('https://zllqqspntmqamzmsxzke.supabase.co', STAGING_REF)).toThrow();
  expect(() => assertTarget(`https://${STAGING_REF}.supabase.co`, '')).toThrow();
  expect(() => assertTarget(`https://${STAGING_REF}.supabase.co`, STAGING_REF)).not.toThrow();
});
test('harness cannot contact external operational services', async () => {
  let calls = 0;
  const guarded = networkGuard(`https://${STAGING_REF}.supabase.co`, async () => { calls++; return new Response(); });
  expect(() => guarded('https://receiver.invalid/webhook')).toThrow();
  expect(calls).toBe(0);
  await guarded(`https://${STAGING_REF}.supabase.co/rest/v1/`);
  expect(calls).toBe(1);
});
test('only an explicitly allowed loopback receiver origin is reachable', async () => {
  let calls = 0;
  const allowed = new Set(['http://127.0.0.1:43123']);
  const guarded = networkGuard(`https://${STAGING_REF}.supabase.co`, async () => { calls++; return new Response(); }, allowed);
  await guarded('http://127.0.0.1:43123/receiver');
  expect(calls).toBe(1);
  expect(() => guarded('http://127.0.0.1:43124/other')).toThrow('external_network_refused');
  expect(calls).toBe(1);
});