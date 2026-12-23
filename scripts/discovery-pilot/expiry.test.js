// Manual staging-only real lease-expiry test: one four-minute wait, mocked output, no website/provider calls.
import { test, expect } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { stagingTarget, signIn, must, opts } from './common.js';
const target = stagingTarget();
test('stale run is closed; a late result saves no finding but keeps usage; the business can recover', async () => {
  const { client: c, userId } = await signIn(target, 'suite');
  const service = createClient(target.url, process.env.SUPABASE_SERVICE_ROLE_KEY, opts);
  const H = 'a'.repeat(64);
  const org = must(await c.rpc('p2_create_organization', { p_name: `Discovery Expiry ${Date.now()} (synthetic)`, p_timezone: 'UTC' }));
  const business = must(await c.from('org_businesses').insert({ organization_id: org, user_id: userId, name: 'Expiry fixture (synthetic)' }).select('id').single()).id;
  const origin = 'https://expiry-fixture.com';
  const args = { p_org: org, p_business: business, p_url: `${origin}/`, p_origin: origin, p_mode: 'fixture' };
  const first = must(await c.rpc('d1_start_discovery', args));
  expect(first.status).toBe('started');
  console.log('expiry: run started; waiting once for its four-minute lease');
  await new Promise((resolve) => setTimeout(resolve, 245000));
  const second = must(await c.rpc('d1_start_discovery', args));
  expect(second.status).toBe('started'); expect(second.run_id).not.toBe(first.run_id);
  const finish = (id, status, findings) => service.rpc('d1_seal_discovery', { p_run: id, p_status: status, p_error_code: status === 'failed' ? 'DATA_FAILED' : '', p_error_message: '', p_pages: [], p_usage: { ai: { calls: 1, input_tokens: 1000, output_tokens: 200 } }, p_findings: findings, p_discarded: 0,
    p_seal: { v: 1, sealed_by: 'server', engine: 'expiry-test/1', mode: 'fixture', origin, pages: [{ kind: 'home', url: `${origin}/`, status: 'read', content_sha256: H }], extraction: { model: 'mock-model', prompt_sha256: H, response_sha256: H }, outcome: { status } } });
  const late = must(await finish(first.run_id, 'completed', [{ field_key: 'sector', suggested_value: 'Late software', evidence_snippet: 'Synthetic quoted evidence', source_url: `${origin}/`, confidence: 0.8, validation_status: 'verified', page_sha256: H }]));
  expect(late).toEqual({ status: 'rejected_not_running', stored: 'failed' });
  expect(must(await c.from('org_discovery_findings').select('id').eq('run_id', first.run_id))).toEqual([]);
  const stored = must(await c.from('org_discovery_runs').select('status,error_code,usage').eq('id', first.run_id).single());
  expect([stored.status, stored.error_code]).toEqual(['failed', 'STALE']);
  expect(stored.usage.ai).toEqual({ calls: 1, input_tokens: 1000, output_tokens: 200 });
  expect(must(await finish(second.run_id, 'no_findings', []))).toEqual({ status: 'saved', findings: 0 });
  expect(must(await c.from('org_businesses').select('sector').eq('id', business).single()).sector).toBeNull();
  console.log('expiry: stale closed, late output discarded, usage preserved, recovery completed');
}, 270000);
