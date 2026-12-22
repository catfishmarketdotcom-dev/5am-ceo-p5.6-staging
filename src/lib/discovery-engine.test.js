// In-memory engine failure and adapter tests. Deny all network access before importing runtime modules.
import { test, expect, afterAll } from 'bun:test';
const oldFetch = globalThis.fetch;
globalThis.fetch = () => { throw new Error('Real network is forbidden in discovery unit tests'); };
const { runDiscovery } = await import('./discovery.server');
const { discoveryMode, fixtureDiscoveryPorts } = await import('./discovery-providers.server');
const at = { organizationId: '11111111-1111-4111-8111-111111111111', businessId: '22222222-2222-4222-8222-222222222222' };
const runId = '33333333-3333-4333-8333-333333333333';
function db(o = {}) {
  const calls = [];
  return { calls, async rpc(fn, args) {
    calls.push([fn, args]);
    if (fn === 'd1_start_discovery') return { data: { status: 'started', run_id: runId }, error: null };
    if (fn === 'd1_progress_discovery') return { data: true, error: null };
    if (o.finishThrows) throw new Error('Synthetic save failure');
    if (o.finishFails) return { data: null, error: { code: 'XX000' } };
    return { data: { status: 'saved', findings: args.p_findings.length }, error: null };
  } };
}
test('fixture mode is staging-only and a live setting cannot enable a real provider', () => {
  const oldMode = process.env.DISCOVERY_PROVIDER_MODE, oldProject = process.env.VITE_SUPABASE_PROJECT_ID;
  try {
    process.env.VITE_SUPABASE_PROJECT_ID = 'ycfgrzuiyebmnwksnekl'; process.env.DISCOVERY_PROVIDER_MODE = 'fixture'; expect(discoveryMode()).toBe('fixture');
    process.env.DISCOVERY_PROVIDER_MODE = 'live'; expect(discoveryMode()).toBe('off');
    process.env.DISCOVERY_PROVIDER_MODE = 'anything'; expect(discoveryMode()).toBe('off');
    delete process.env.DISCOVERY_PROVIDER_MODE; expect(discoveryMode()).toBe('off');
    process.env.DISCOVERY_PROVIDER_MODE = 'fixture'; process.env.VITE_SUPABASE_PROJECT_ID = 'not-staging'; expect(discoveryMode()).toBe('off');
  } finally {
    if (oldMode === undefined) delete process.env.DISCOVERY_PROVIDER_MODE; else process.env.DISCOVERY_PROVIDER_MODE = oldMode;
    if (oldProject === undefined) delete process.env.VITE_SUPABASE_PROJECT_ID; else process.env.VITE_SUPABASE_PROJECT_ID = oldProject;
  }
});
test('fixture engine never contacts a real site and has no real tokens or cost', async () => {
  const c = db(); const result = await runDiscovery(c, at, 'https://www.synthetic-test.com/', fixtureDiscoveryPorts());
  expect(result).toEqual({ status: 'completed', runId, findings: 8, discarded: 2 });
  const final = c.calls.find(([fn]) => fn === 'd1_finish_discovery')[1];
  expect(final.p_usage).toMatchObject({ mode: 'fixture', scrape: { attempts: 3, pages: 3, credits: null, cost_status: 'unknown' }, ai: { model: 'fixture', calls: 1, input_tokens: null, output_tokens: null, cost_credits: null, cost_status: 'unknown' } });
});
test('provider failure and an accounting save failure remain independently visible', async () => {
  for (const opts of [{ finishFails: true }, { finishThrows: true }]) {
    const c = db(opts); const p = fixtureDiscoveryPorts(); p.extract = async () => { throw new Error('Mock AI failed'); };
    const result = await runDiscovery(c, at, 'https://www.synthetic-test.com/', p);
    expect(result).toMatchObject({ status: 'failed', code: 'AI_FAILED', accounting: 'not_saved' });
    expect(result.message).toContain('Usage could not be saved');
    const final = c.calls.find(([fn]) => fn === 'd1_finish_discovery')[1];
    expect(final.p_usage.ai.calls).toBe(1);
    expect(final.p_findings).toEqual([]);
  }
});
test('malformed extraction preserves measured usage on the failed run', async () => {
  const c = db(); const p = fixtureDiscoveryPorts(); p.extract = async () => ({ text: 'not JSON', inputTokens: 4321, outputTokens: 234 });
  const result = await runDiscovery(c, at, 'https://www.synthetic-test.com/', p);
  expect(result).toMatchObject({ status: 'failed', code: 'AI_OUTPUT_INVALID', accounting: 'saved' });
  expect(c.calls.find(([fn]) => fn === 'd1_finish_discovery')[1].p_usage.ai).toMatchObject({ calls: 1, input_tokens: 4321, output_tokens: 234 });
});

afterAll(() => { globalThis.fetch = oldFetch; });
test('input and output token ceilings fail closed and keep usage, with one AI call', async () => {
  for (const measured of [{ inputTokens: 30001, outputTokens: 5 }, { inputTokens: 100, outputTokens: 4097 }]) {
    const c = db(); const p = fixtureDiscoveryPorts(); let calls = 0;
    p.extract = async ({ maxOutputTokens, prompt }) => {
      calls++; expect(maxOutputTokens).toBe(4096); expect(prompt.length).toBeLessThan(28000);
      return { text: '{"findings":[]}', ...measured };
    };
    const result = await runDiscovery(c, at, 'https://www.synthetic-test.com/', p);
    expect(result).toMatchObject({ status: 'failed', code: 'USAGE_LIMIT', accounting: 'saved' });
    expect(calls).toBe(1);
    const stored = c.calls.find(([fn]) => fn === 'd1_finish_discovery')[1];
    expect(stored.p_usage.ai).toMatchObject({ input_tokens: measured.inputTokens, output_tokens: measured.outputTokens });
    expect(stored.p_findings).toEqual([]);
  }
});
