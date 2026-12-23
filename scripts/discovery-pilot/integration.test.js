// Manual-only staging verification for website discovery. Real staging database and access rules; providers are mocked.
// DISCOVERY_PILOT_STAGING=ycfgrzuiyebmnwksnekl bun test scripts/discovery-pilot/integration.test.js
// No website, scraper or AI service is contacted: the network guard allows the staging backend only.
import { test, expect, beforeAll } from 'bun:test';
import { createClient } from '@supabase/supabase-js';
import { stagingTarget, must, opts, signIn } from './common.js';
import { runDiscovery } from '../../src/lib/discovery.server.ts';

const target = stagingTarget();
const stamp = Date.now().toString(36);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let suite, demo, fuur, viewer, anon, service, org1, org2;
let hostCounter = 0;
const site = () => `https://www.synthetic-discovery-${stamp}-${++hostCounter}.com`;

const PAGES = {
  '/': '# Synthetic Co\n\nSynthetic Co builds **route planning software** for couriers. Our head office is in Leeds, England. We also keep an office in York, England.\n',
  '/about': '# About\n\nWe serve independent courier firms with under twenty vans. Our tone is direct and friendly.\n',
  '/pricing': '# Pricing\n\nPlans start at 15 pounds per month, billed monthly.\n',
};
const findingsFor = (origin) => [
  { field: 'sector', value: 'Route planning software for couriers', evidence: 'Synthetic Co builds route planning software for couriers', source_url: `${origin}/`, confidence: 0.9 },
  { field: 'location', value: 'Leeds, England', evidence: 'Our head office is in Leeds, England', source_url: `${origin}/`, confidence: 0.8 },
  { field: 'location', value: 'York, England', evidence: 'We also keep an office in York, England', source_url: `${origin}/`, confidence: 0.5 },
  { field: 'target_customers', value: 'Independent courier firms with under twenty vans', evidence: 'We serve independent courier firms with under twenty vans', source_url: `${origin}/about`, confidence: 0.85 },
  { field: 'products_services', value: 'Plans from 15 pounds per month', evidence: 'Plans start at 15 pounds per month, billed monthly', source_url: `${origin}/pricing`, confidence: 0.8 },
  { field: 'competitors', value: 'Rival Routes', evidence: 'Unlike Rival Routes we never charge per stop', source_url: `${origin}/`, confidence: 0.6 },
  { field: 'country', value: 'England', evidence: '', source_url: `${origin}/`, confidence: 0.5 },
  { field: 'marketing_strategy', value: 'Referrals', evidence: 'We grow through courier referrals', source_url: 'https://elsewhere.example/about', confidence: 0.5 },
];
function ports(url, o = {}) {
  const origin = new URL(url).origin;
  const calls = { resolve: 0, robots: 0, scrape: [], extract: 0 };
  return {
    calls, mode: 'fixture', model: 'mock-model', pricing: { input: 0.000003, output: 0.000015 },
    async resolveHost() { calls.resolve++; return o.ips ?? ['93.184.216.34']; },
    async fetchRobots() { calls.robots++; if (o.robots === 'unavailable') return { status: 'unavailable' }; return o.robots ? { status: 'found', text: o.robots } : { status: 'missing' }; },
    async scrape(pageUrl) {
      calls.scrape.push(pageUrl);
      if (o.delay) await sleep(o.delay);
      const path = new URL(pageUrl).pathname;
      if (o.scrapeFail?.(path, calls.scrape.length)) throw new Error('Synthetic provider timeout');
      return { markdown: PAGES[path] ?? '', links: path === '/' ? [`${origin}/about`, `${origin}/pricing`, 'https://elsewhere.example/about'] : [] };
    },
    async extract() { calls.extract++; if (o.aiFail) throw new Error('Synthetic AI failure'); return { text: o.aiText ?? JSON.stringify({ findings: findingsFor(origin) }), inputTokens: 1000, outputTokens: 200 }; },
  };
}
const newOrg = async (label) => must(await suite.client.rpc('p2_create_organization', { p_name: `Discovery Suite ${stamp} ${label} (synthetic)`, p_timezone: 'UTC' }));
const newBusiness = async (orgId, name, extra = {}) => must(await suite.client.from('org_businesses').insert({ name: `${name} (synthetic)`, organization_id: orgId, user_id: suite.userId, ...extra }).select('id').single()).id;
const tenant = (orgId, businessId) => ({ organizationId: orgId, businessId });
const runs = async (businessId) => must(await suite.client.from('org_discovery_runs').select('*').eq('business_id', businessId).order('created_at'));
const run = async (id) => must(await suite.client.from('org_discovery_runs').select('*').eq('id', id).single());
const findings = async (runId) => must(await suite.client.from('org_discovery_findings').select('*').eq('run_id', runId).order('field_key').order('suggested_value'));
const business = async (id) => must(await suite.client.from('org_businesses').select('*').eq('id', id).single());
const decide = (client, id, action, value = '', confirm = false) => client.rpc('d1_decide_finding', { p_finding: id, p_action: action, p_value: value, p_confirm_replace: confirm, p_note: '' });
// The operator's own client starts the run; only the server (service) client can seal it.
const go = (orgId, businessId, url, p) => runDiscovery(suite.client, tenant(orgId, businessId), url, p, service);
const H = 'a'.repeat(64);
const sealFor = (origin, status, o = {}) => ({ v: 1, sealed_by: 'server', engine: 'integration-test/1', mode: 'fixture', origin,
  pages: [{ kind: 'home', url: `${origin}/`, status: 'read', content_sha256: H }],
  extraction: status === 'failed' ? null : { model: 'mock-model', prompt_sha256: H, response_sha256: H }, outcome: { status }, ...o });
const sealRun = (client, runId, status, list, origin, o = {}) => client.rpc('d1_seal_discovery', { p_run: runId, p_status: status, p_error_code: status === 'failed' ? 'DATA_FAILED' : '', p_error_message: '',
  p_pages: [], p_usage: o.usage ?? { probe: true }, p_findings: list, p_discarded: 0, p_seal: 'seal' in o ? o.seal : sealFor(origin, status, o.sealPatch) });
const state = {};

beforeAll(async () => {
  [suite, demo, fuur, viewer] = await Promise.all(['suite', 'demo', 'fuur', 'viewer'].map((tag) => signIn(target, tag)));
  anon = createClient(target.url, target.anonKey, opts);
  service = createClient(target.url, process.env.SUPABASE_SERVICE_ROLE_KEY, opts);
  org1 = await newOrg('A');
  org2 = await newOrg('B');
});

test('invalid and private addresses are refused before anything is recorded or contacted', async () => {
  const b = state.b1 = await newBusiness(org1, 'Guards');
  for (const [url, code] of [['fuur.ai', 'INVALID_URL'], ['http://www.example.com', 'INVALID_URL'], ['https://127.0.0.1/', 'UNSAFE_URL'], ['https://localhost', 'UNSAFE_URL'], ['https://[::1]/', 'UNSAFE_URL'], ['https://intranet.local/', 'UNSAFE_URL'], ['https://user:pw@site.com/', 'UNSAFE_URL'], ['https://169.254.169.254/latest', 'UNSAFE_URL']]) {
    const p = ports('https://unused.example.com');
    const result = await go(org1, b, url, p);
    expect(result).toMatchObject({ status: 'failed', code });
    expect(p.calls).toEqual({ resolve: 0, robots: 0, scrape: [], extract: 0 });
  }
  expect((await runs(b)).length).toBe(0);
});

test('a public name that resolves to a private address is stopped before any page is read', async () => {
  const url = site(); const p = ports(url, { ips: ['93.184.216.34', '10.0.0.5'] });
  const result = await go(org1, state.b1, url, p);
  expect(result).toMatchObject({ status: 'failed', code: 'UNSAFE_URL' });
  expect(p.calls.scrape.length + p.calls.extract + p.calls.robots).toBe(0);
  const stored = await run(result.runId);
  expect([stored.status, stored.error_code, stored.findings_count, stored.stage]).toEqual(['failed', 'UNSAFE_URL', 0, 'done']);
});

test('robots.txt is respected: a disallowed home page or unreadable rules stop the run; a disallowed page is skipped', async () => {
  let url = site(); let p = ports(url, { robots: 'User-agent: *\nDisallow: /\n' });
  expect(await go(org1, state.b1, url, p)).toMatchObject({ status: 'failed', code: 'ROBOTS_DISALLOWED' });
  expect(p.calls.scrape.length + p.calls.extract).toBe(0);
  url = site(); p = ports(url, { robots: 'unavailable' });
  expect(await go(org1, state.b1, url, p)).toMatchObject({ status: 'failed', code: 'ROBOTS_UNAVAILABLE' });
  expect(p.calls.scrape.length + p.calls.extract).toBe(0);
  url = site(); p = ports(url, { robots: 'User-agent: *\nDisallow: /pricing\n' });
  const result = await go(org1, state.b1, url, p);
  expect(result.status).toBe('completed');
  expect(p.calls.scrape).toEqual([`${url}/`, `${url}/about`]);
  expect((await run(result.runId)).pages.map((x) => [x.kind, x.status])).toEqual([['home', 'read'], ['about', 'read'], ['pricing', 'blocked_by_robots']]);
});

test('a full run reads three pages, calls the AI once and stores evidence-checked findings with usage', async () => {
  const b = state.b2 = await newBusiness(org1, 'Review', { sector: 'Existing industry (synthetic)' });
  const url = state.url2 = site(); const p = ports(url);
  const result = await go(org1, b, url, p);
  expect(result).toMatchObject({ status: 'completed', findings: 6, discarded: 2 });
  expect(p.calls.scrape).toEqual([`${url}/`, `${url}/about`, `${url}/pricing`]);
  expect(p.calls.extract).toBe(1);
  const stored = await run(result.runId);
  expect([stored.status, stored.stage, stored.findings_count, stored.discarded_count, stored.provider_mode, stored.website_url]).toEqual(['completed', 'done', 6, 2, 'fixture', `${url}/`]);
  expect(stored.usage).toMatchObject({ scrape: { attempts: 3, pages: 3 }, ai: { model: 'mock-model', calls: 1, input_tokens: 1000, output_tokens: 200, cost_credits: 0.006, cost_status: 'estimated' } });
  const rows = await findings(result.runId);
  expect(rows.map((f) => [f.field_key, f.suggested_value, f.validation_status, f.status])).toEqual([
    ['competitors', 'Rival Routes', 'unverified', 'pending'],
    ['location', 'Leeds, England', 'conflicting', 'pending'],
    ['location', 'York, England', 'conflicting', 'pending'],
    ['products_services', 'Plans from 15 pounds per month', 'verified', 'pending'],
    ['sector', 'Route planning software for couriers', 'verified', 'pending'],
    ['target_customers', 'Independent courier firms with under twenty vans', 'verified', 'pending'],
  ]);
  expect(rows.every((f) => f.source_url.startsWith(url) && f.evidence_snippet.length >= 12)).toBe(true);
  // Provenance: the run is sealed by the server and every finding carries the fingerprint of a sealed, read page.
  expect([stored.seal_status, typeof stored.sealed_at, stored.seal.sealed_by, stored.seal.mode, stored.seal.origin, stored.seal.outcome.status]).toEqual(['sealed', 'string', 'server', 'fixture', url, 'completed']);
  expect(stored.seal.pages.map((x) => [x.kind, x.url, x.status, /^[0-9a-f]{64}$/.test(x.content_sha256)])).toEqual([['home', `${url}/`, 'read', true], ['about', `${url}/about`, 'read', true], ['pricing', `${url}/pricing`, 'read', true]]);
  expect(stored.seal.extraction).toMatchObject({ model: 'mock-model', returned: 8, kept: 6, outcome: 'validated' });
  const sealedHash = Object.fromEntries(stored.seal.pages.map((x) => [x.url, x.content_sha256]));
  expect(rows.every((f) => f.sealed === true && f.page_sha256 === sealedHash[f.source_url])).toBe(true);
  // Discovery alone never changes the Business Brain.
  expect((await business(b)).sector).toBe('Existing industry (synthetic)');
  expect((await business(b)).target_customers).toBeNull();
  state.run2 = result.runId; state.rows2 = Object.fromEntries(rows.map((f) => [`${f.field_key}:${f.suggested_value}`, f.id]));
});

test('a repeat of the same website straight away is refused as a duplicate without contacting anything', async () => {
  const p = ports(state.url2);
  const result = await go(org1, state.b2, state.url2, p);
  expect(result).toMatchObject({ status: 'duplicate', runId: state.run2 });
  expect(p.calls).toEqual({ resolve: 0, robots: 0, scrape: [], extract: 0 });
  expect((await runs(state.b2)).length).toBe(1);
});

test('two simultaneous starts for one business produce exactly one run', async () => {
  const b = state.b3 = await newBusiness(org1, 'Concurrency');
  const urlA = site(), urlB = site();
  const results = await Promise.all([go(org1, b, urlA, ports(urlA, { delay: 700 })), go(org1, b, urlB, ports(urlB, { delay: 700 }))]);
  expect(results.map((r) => r.status).sort()).toEqual(['completed', 'in_progress']);
  expect((await runs(b)).length).toBe(1);
});

test('an AI answer that breaks the contract fails the run, saves no finding and keeps the measured usage', async () => {
  for (const aiText of ['Sorry, I cannot help with that.', JSON.stringify({ findings: [{ field: 'bank_details', value: 'x', evidence: 'y', source_url: 'z', confidence: 0.5 }] }), JSON.stringify({ findings: [{ field: 'sector', value: 'Software', evidence: 'Synthetic Co builds route planning software', source_url: 'x', confidence: 9 }] })]) {
    const b = await newBusiness(org1, 'Contract');
    const url = site();
    const result = await go(org1, b, url, ports(url, { aiText }));
    expect(result).toMatchObject({ status: 'failed', code: 'AI_OUTPUT_INVALID' });
    const stored = await run(result.runId);
    expect([stored.status, stored.error_code, stored.findings_count]).toEqual(['failed', 'AI_OUTPUT_INVALID', 0]);
    expect(stored.usage.ai).toMatchObject({ calls: 1, input_tokens: 1000, output_tokens: 200 });
    expect((await findings(result.runId)).length).toBe(0);
  }
});

test('provider failures: a page read is retried once, a dead site and a failed AI call end in clear failed states, and a retry is allowed', async () => {
  const b = state.b3;
  let url = site(); let p = ports(url, { scrapeFail: (path) => path === '/' });
  let result = await go(org1, b, url, p);
  expect(result).toMatchObject({ status: 'failed', code: 'SCRAPE_FAILED' });
  expect([p.calls.scrape.length, p.calls.extract]).toEqual([2, 0]);
  expect((await run(result.runId)).usage.scrape).toMatchObject({ attempts: 2, pages: 0 });
  // Same website again after a failure is allowed (only finished successes count as duplicates); first read fails, retry succeeds.
  p = ports(url, { scrapeFail: (_path, n) => n === 1 });
  result = await go(org1, b, url, p);
  expect(result.status).toBe('completed');
  expect(p.calls.scrape.length).toBe(4);
  url = site(); p = ports(url, { aiFail: true });
  result = await go(org1, b, url, p);
  expect(result).toMatchObject({ status: 'failed', code: 'AI_FAILED' });
  const stored = await run(result.runId);
  expect([stored.status, stored.error_code, stored.findings_count, stored.usage.ai.calls, stored.usage.ai.input_tokens]).toEqual(['failed', 'AI_FAILED', 0, 1, null]);
  expect(p.calls.extract).toBe(1); // never retried automatically
});

test('per-run usage ceiling: page reads never exceed five attempts', async () => {
  const b = state.b4 = await newBusiness(org1, 'Ceiling');
  const url = site(); const p = ports(url, { scrapeFail: (path, n) => path !== '/' || n === 1 });
  const result = await go(org1, b, url, p);
  expect(p.calls.scrape.length).toBe(5);
  const stored = await run(result.runId);
  expect(stored.usage.scrape).toMatchObject({ attempts: 5, pages: 1 });
  expect(stored.pages.map((x) => [x.kind, x.status])).toEqual([['home', 'read'], ['about', 'failed'], ['pricing', 'skipped_budget']]);
  expect(p.calls.extract).toBe(1);
});

test('review: accept, replacement confirmation, reject, edit, unverified evidence, conflicts and repeat decisions', async () => {
  const b = state.b2; const id = (k) => state.rows2[k]; const c = suite.client;
  // Accept into an empty field.
  expect(must(await decide(c, id('target_customers:Independent courier firms with under twenty vans'), 'accept'))).toEqual({ status: 'accepted', replaced_existing: false });
  expect((await business(b)).target_customers).toBe('Independent courier firms with under twenty vans');
  // An existing value is never overwritten without explicit confirmation.
  const sector = id('sector:Route planning software for couriers');
  expect(must(await decide(c, sector, 'accept'))).toEqual({ status: 'confirmation_required', current_value: 'Existing industry (synthetic)' });
  expect((await business(b)).sector).toBe('Existing industry (synthetic)');
  expect(must(await c.from('org_discovery_findings').select('status').eq('id', sector).single()).status).toBe('pending');
  expect(must(await c.from('org_discovery_reviews').select('id').eq('finding_id', sector)).length).toBe(0);
  expect(must(await decide(c, sector, 'accept', '', true))).toEqual({ status: 'accepted', replaced_existing: true });
  expect((await business(b)).sector).toBe('Route planning software for couriers');
  expect(must(await c.from('org_discovery_reviews').select('action,previous_value,applied_value,replaced_existing,reviewer_id').eq('finding_id', sector))).toEqual([{ action: 'accepted', previous_value: 'Existing industry (synthetic)', applied_value: 'Route planning software for couriers', replaced_existing: true, reviewer_id: suite.userId }]);
  // Reject leaves the Business Brain alone.
  expect(must(await decide(c, id('products_services:Plans from 15 pounds per month'), 'reject'))).toEqual({ status: 'rejected' });
  expect((await business(b)).products_services).toBeNull();
  // Unverified evidence cannot be accepted as-is; it can be edited by a person.
  const unverified = id('competitors:Rival Routes');
  const refused = await decide(c, unverified, 'accept');
  expect(refused.error?.code).toBe('22023');
  expect((await business(b)).competitors).toBeNull();
  expect((await decide(c, unverified, 'edit', '   ')).error?.code).toBe('22023');
  expect(must(await decide(c, unverified, 'edit', ' Rival Routes Ltd '))).toEqual({ status: 'edited', replaced_existing: false });
  expect((await business(b)).competitors).toBe('Rival Routes Ltd');
  // Conflicting values: applying one sets the other aside, with history for both.
  expect(must(await decide(c, id('location:Leeds, England'), 'accept'))).toEqual({ status: 'accepted', replaced_existing: false });
  expect(must(await c.from('org_discovery_findings').select('status').eq('id', id('location:York, England')).single()).status).toBe('superseded');
  expect((await business(b)).location).toBe('Leeds, England');
  // A decided finding cannot be decided again.
  expect(must(await decide(c, sector, 'reject'))).toEqual({ status: 'already_decided', stored: 'accepted' });
  const history = must(await c.from('org_discovery_reviews').select('action').eq('run_id', state.run2));
  expect(history.map((h) => h.action).sort()).toEqual(['accepted', 'accepted', 'accepted', 'edited', 'rejected', 'superseded']);
  expect(must(await c.from('org_discovery_findings').select('id').eq('run_id', state.run2).eq('status', 'pending')).length).toBe(0);
});

test('tenant isolation: other organisations, the Fuur tenant and signed-out callers see and change nothing', async () => {
  const b = state.b5 = await newBusiness(org1, 'Isolation');
  const url = site();
  const result = await go(org1, b, url, ports(url));
  const pending = (await findings(result.runId)).find((f) => f.validation_status === 'verified');
  for (const outsider of [demo.client, fuur.client, viewer.client, anon]) {
    for (const table of ['org_discovery_runs', 'org_discovery_findings', 'org_discovery_reviews']) {
      const read = await outsider.from(table).select('id').eq('organization_id', org1);
      expect(read.data ?? []).toEqual([]);
    }
    expect((await outsider.rpc('d1_start_discovery', { p_org: org1, p_business: b, p_url: `${site()}/`, p_origin: site(), p_mode: 'fixture' })).error).toBeTruthy();
    expect((await decide(outsider, pending.id, 'accept')).error).toBeTruthy();
    expect((await decide(outsider, pending.id, 'reject')).error).toBeTruthy();
    expect((await outsider.rpc('d1_finish_discovery', { p_run: result.runId, p_status: 'failed', p_error_code: 'X', p_error_message: '', p_pages: [], p_usage: {}, p_findings: [], p_discarded: 0 })).error).toBeTruthy();
    expect((await sealRun(outsider, result.runId, 'failed', [], url)).error).toBeTruthy();
  }
  // A member cannot aim their own organisation at another organisation's business.
  const demoBusiness = must(await demo.client.from('org_businesses').select('id,organization_id').limit(1).single());
  expect((await suite.client.rpc('d1_start_discovery', { p_org: org1, p_business: demoBusiness.id, p_url: `${site()}/`, p_origin: site(), p_mode: 'fixture' })).error?.code).toBe('42501');
  expect((await suite.client.rpc('d1_start_discovery', { p_org: demoBusiness.organization_id, p_business: demoBusiness.id, p_url: `${site()}/`, p_origin: site(), p_mode: 'fixture' })).error?.code).toBe('42501');
  expect((await go(org1, demoBusiness.id, site(), ports(site())))).toMatchObject({ status: 'failed', code: 'DATA_FAILED' });
  // Nothing changed for the owner, and the Fuur tenant holds no discovery data at all.
  expect(must(await suite.client.from('org_discovery_findings').select('status').eq('id', pending.id).single()).status).toBe('pending');
  expect((await run(result.runId)).status).toBe('completed');
  for (const table of ['org_discovery_runs', 'org_discovery_findings', 'org_discovery_reviews']) expect(must(await fuur.client.from(table).select('id')).length).toBe(0);
  state.pending5 = pending.id; state.run5 = result.runId;
});

test('access rules: members cannot write the tables directly, a viewer can read but not run or decide, history cannot be altered', async () => {
  const c = suite.client;
  const review = must(await c.from('org_discovery_reviews').select('id').eq('run_id', state.run2).limit(1).single());
  const attempts = [
    c.from('org_discovery_runs').insert({ organization_id: org1, business_id: state.b5, user_id: suite.userId, website_url: 'https://x.example.com/', normalized_origin: 'https://x.example.com', provider_mode: 'fixture', lease_expires_at: new Date().toISOString() }).select('id'),
    c.from('org_discovery_runs').update({ status: 'completed' }).eq('id', state.run5).select('id'),
    c.from('org_discovery_runs').delete().eq('id', state.run5).select('id'),
    c.from('org_discovery_findings').update({ status: 'accepted' }).eq('id', state.pending5).select('id'),
    c.from('org_discovery_findings').delete().eq('id', state.pending5).select('id'),
    c.from('org_discovery_reviews').update({ action: 'rejected' }).eq('id', review.id).select('id'),
    c.from('org_discovery_reviews').delete().eq('id', review.id).select('id'),
    service.from('org_discovery_reviews').update({ action: 'rejected' }).eq('id', review.id).select('id'),
    service.from('org_discovery_reviews').delete().eq('id', review.id).select('id'),
  ];
  for (const attempt of attempts) { const r = await attempt; expect(r.error).toBeTruthy(); expect(r.data ?? []).toEqual([]); }
  expect(must(await c.from('org_discovery_reviews').select('action').eq('id', review.id).single())).toBeTruthy();
  // Invite the synthetic viewer into this organisation, then check read-only behaviour.
  const invitation = must(await c.rpc('p2_invite', { p_org: org1, p_email: 'discovery-suite-viewer@discovery-pilot.invalid', p_role: 'viewer' }));
  must(await viewer.client.rpc('p2_accept_invite', { p_token: invitation.token }));
  expect(must(await viewer.client.from('org_discovery_runs').select('id').eq('id', state.run5)).length).toBe(1);
  expect(must(await viewer.client.from('org_discovery_findings').select('id').eq('id', state.pending5)).length).toBe(1);
  expect((await viewer.client.rpc('d1_start_discovery', { p_org: org1, p_business: state.b5, p_url: `${site()}/`, p_origin: site(), p_mode: 'fixture' })).error?.code).toBe('42501');
  expect((await decide(viewer.client, state.pending5, 'accept')).error?.code).toBe('42501');
  expect((await decide(viewer.client, state.pending5, 'reject')).error?.code).toBe('42501');
  expect(must(await c.from('org_discovery_findings').select('status').eq('id', state.pending5).single()).status).toBe('pending');
});

test('rollback: a result with one bad finding saves nothing and leaves the run open to be closed cleanly', async () => {
  const b = await newBusiness(org2, 'Rollback'); const c = suite.client; const origin = site();
  const started = must(await c.rpc('d1_start_discovery', { p_org: org2, p_business: b, p_url: `${origin}/`, p_origin: origin, p_mode: 'fixture' }));
  expect(started.status).toBe('started');
  const good = { field_key: 'sector', suggested_value: 'Software', evidence_snippet: 'Synthetic Co builds software', source_url: `${origin}/`, confidence: 0.9, validation_status: 'verified', page_sha256: H };
  const finish = (status, list) => sealRun(service, started.run_id, status, list, origin);
  const { page_sha256: _none, ...unhashed } = good;
  for (const bad of [{ ...good, field_key: 'bank_details' }, { ...good, confidence: 4 }, { ...good, evidence_snippet: 'short' }, { ...good, source_url: 'http://insecure.example.com/' }, { ...good, field_key: 'country', suggested_value: 'x'.repeat(150) },
    // Evidence that does not match a page the server sealed is refused, however it is labelled.
    { ...good, field_key: 'location', page_sha256: 'b'.repeat(64) }, { ...good, field_key: 'location', source_url: `${origin}/about` }, { ...unhashed, field_key: 'location' }]) {
    expect((await finish('completed', [good, bad])).error).toBeTruthy();
    expect((await findings(started.run_id)).length).toBe(0);
    expect((await run(started.run_id)).status).toBe('running');
  }
  expect((await finish('completed', [])).error?.code).toBe('22023');
  expect((await finish('no_findings', [good])).error?.code).toBe('22023');
  expect(must(await finish('failed', []))).toEqual({ status: 'saved', findings: 0 });
  // A second, late result never changes the stored outcome.
  expect(must(await finish('completed', [good]))).toEqual({ status: 'rejected_not_running', stored: 'failed' });
  expect((await findings(started.run_id)).length).toBe(0);
  expect((await run(started.run_id)).error_code).toBe('DATA_FAILED');
});

test('daily usage limit: the sixth run for a business in 24 hours is refused without contacting anything', async () => {
  const b = await newBusiness(org2, 'Limit');
  for (let i = 0; i < 5; i++) { const url = site(); expect((await go(org2, b, url, ports(url, { robots: 'User-agent: *\nDisallow: /\n' }))).status).toBe('failed'); }
  const url = site(); const p = ports(url);
  const result = await go(org2, b, url, p);
  expect(result).toMatchObject({ status: 'limit_reached', scope: 'business', limit: 5 });
  expect(p.calls).toEqual({ resolve: 0, robots: 0, scrape: [], extract: 0 });
  expect((await runs(b)).length).toBe(5);
});

test('organisation daily ceiling is atomic across different businesses', async () => {
  const org = await newOrg('Organisation ceiling');
  const businesses = [];
  for (let i = 0; i < 5; i++) businesses.push(await newBusiness(org, `Quota ${i}`));
  // Fill 19 of 20 slots without a provider call.
  for (let i = 0; i < 19; i++) {
    const origin = site();
    const started = must(await suite.client.rpc('d1_start_discovery', { p_org: org, p_business: businesses[Math.floor(i / 5)], p_url: `${origin}/`, p_origin: origin, p_mode: 'fixture' }));
    expect(started.status).toBe('started');
    must(await sealRun(service, started.run_id, 'no_findings', [], origin));
  }
  const url1 = site(), url2 = site();
  const p1 = ports(url1, { delay: 100 }), p2 = ports(url2, { delay: 100 });
  const result = await Promise.all([go(org, businesses[3], url1, p1), go(org, businesses[4], url2, p2)]);
  expect(result.map((r) => r.status).sort()).toEqual(['completed', 'limit_reached']);
  const refused = result.find((r) => r.status === 'limit_reached');
  expect(refused).toMatchObject({ scope: 'organization', limit: 20 });
  expect(must(await suite.client.from('org_discovery_runs').select('id').eq('organization_id', org)).length).toBe(20);
});

test('two conflicting approvals at once do not deadlock or apply both values', async () => {
  const org = await newOrg('Conflicting decisions'); const b = await newBusiness(org, 'Conflict'); const url = site();
  const result = await go(org, b, url, ports(url)); const row = await findings(result.runId);
  const locations = row.filter((f) => f.field_key === 'location');
  const results = await Promise.all(locations.map((f) => decide(suite.client, f.id, 'accept').then(must)));
  expect(results.map((r) => r.status).sort()).toEqual(['accepted', 'already_decided']);
  expect(must(await suite.client.from('org_discovery_findings').select('status').eq('run_id', result.runId).eq('field_key', 'location')).map((r) => r.status).sort()).toEqual(['accepted', 'superseded']);
  expect(must(await suite.client.from('org_discovery_reviews').select('action').eq('run_id', result.runId).eq('field_key', 'location')).map((r) => r.action).sort()).toEqual(['accepted', 'superseded']);
});

test('the database refuses a live-labelled run even if a caller bypasses the app', async () => {
  const org = await newOrg('No live calls'); const b = await newBusiness(org, 'Live blocked'); const origin = site();
  const attempted = await suite.client.rpc('d1_start_discovery', { p_org: org, p_business: b, p_url: `${origin}/`, p_origin: origin, p_mode: 'live' });
  expect(attempted.error?.code).toBe('23514');
  expect((await runs(b)).length).toBe(0);
});

test('provenance: only the server can seal; an operator cannot forge verified evidence; incomplete seals are refused; unsealed results cannot be accepted', async () => {
  const org = await newOrg('Provenance'); const b = await newBusiness(org, 'Provenance'); const origin = site(); const c = suite.client;
  const started = must(await c.rpc('d1_start_discovery', { p_org: org, p_business: b, p_url: `${origin}/`, p_origin: origin, p_mode: 'fixture' }));
  const forged = [{ field_key: 'sector', suggested_value: 'Forged by operator', evidence_snippet: 'A quote the operator invented', source_url: `${origin}/`, confidence: 1, validation_status: 'verified', page_sha256: H }];
  // The signed-in operator who started the run, a viewer and a signed-out caller cannot seal, finish or annotate it by any route.
  for (const client of [c, viewer.client, anon]) {
    const denied = [
      await sealRun(client, started.run_id, 'completed', forged, origin),
      await client.rpc('d1_seal_progress', { p_run: started.run_id, p_stage: 'saving', p_pages: [] }),
      await client.rpc('d1_finish_discovery', { p_run: started.run_id, p_status: 'completed', p_error_code: '', p_error_message: '', p_pages: [], p_usage: {}, p_findings: forged, p_discarded: 0 }),
      await client.rpc('d1_progress_discovery', { p_run: started.run_id, p_stage: 'saving', p_pages: [] }),
    ];
    for (const r of denied) { expect(r.error).toBeTruthy(); expect(r.data ?? null).toBeNull(); }
  }
  expect((await sealRun(c, started.run_id, 'completed', forged, origin)).error?.code).toBe('42501');
  expect((await c.rpc('d1_finish_discovery', { p_run: started.run_id, p_status: 'completed', p_error_code: '', p_error_message: '', p_pages: [], p_usage: {}, p_findings: forged, p_discarded: 0 })).error?.code).toBe('42501');
  expect((await findings(started.run_id)).length).toBe(0);
  expect([(await run(started.run_id)).status, (await run(started.run_id)).seal_status, (await run(started.run_id)).stage]).toEqual(['running', 'unsealed', 'checking']);
  // Even the server is refused when the seal is missing, mislabelled, or incomplete.
  const good = [{ ...forged[0], suggested_value: 'Sealed software' }];
  for (const o of [{ seal: null }, { seal: {} }, { sealPatch: { sealed_by: 'operator' } }, { sealPatch: { mode: 'live' } }, { sealPatch: { origin: 'https://www.other-site.com' } },
    { sealPatch: { outcome: { status: 'failed' } } }, { sealPatch: { extraction: null } }, { sealPatch: { extraction: { model: 'mock-model', prompt_sha256: H } } },
    { sealPatch: { pages: [{ kind: 'home', url: `${origin}/`, status: 'read' }] } }, { sealPatch: { pages: [{ kind: 'home', url: `${origin}/`, status: 'failed' }] } }, { sealPatch: { pages: 'none' } }]) {
    expect((await sealRun(service, started.run_id, 'completed', good, origin, o)).error?.code).toBe('22023');
    expect((await findings(started.run_id)).length).toBe(0);
    expect((await run(started.run_id)).status).toBe('running');
  }
  expect((await sealRun(service, started.run_id, 'no_findings', [], origin, { sealPatch: { extraction: null } })).error?.code).toBe('22023');
  // A complete server seal is stored with the result.
  const two = [...good, { ...good[0], field_key: 'voice_notes', suggested_value: 'Plain and direct' }];
  expect(must(await sealRun(service, started.run_id, 'completed', two, origin))).toEqual({ status: 'saved', findings: 2 });
  const stored = await run(started.run_id);
  expect([stored.status, stored.seal_status, stored.seal.sealed_by, stored.seal.pages[0].content_sha256]).toEqual(['completed', 'sealed', 'server', H]);
  const rows = await findings(started.run_id);
  expect(rows.map((f) => [f.sealed, f.page_sha256])).toEqual([[true, H], [true, H]]);
  // Founder decisions are audited separately from provider evidence.
  expect(must(await decide(c, rows.find((f) => f.field_key === 'sector').id, 'accept'))).toEqual({ status: 'accepted', replaced_existing: false });
  expect(must(await decide(c, rows.find((f) => f.field_key === 'voice_notes').id, 'edit', 'Written by the founder'))).toEqual({ status: 'edited', replaced_existing: false });
  const history = must(await c.from('org_discovery_reviews').select('action,evidence_origin,applied_value,suggested_value').eq('run_id', started.run_id).order('action'));
  expect(history).toEqual([
    { action: 'accepted', evidence_origin: 'sealed_provider', applied_value: 'Sealed software', suggested_value: 'Sealed software' },
    { action: 'edited', evidence_origin: 'founder_edit', applied_value: 'Written by the founder', suggested_value: 'Plain and direct' },
  ]);
  // Results stored before sealing existed are unsealed: they can never be accepted as-is.
  const legacy = must(await c.from('org_discovery_findings').select('id,run_id,business_id,field_key').eq('sealed', false).eq('status', 'pending').eq('validation_status', 'verified').limit(1)).at(0);
  expect(legacy).toBeTruthy();
  expect(must(await c.from('org_discovery_runs').select('seal_status').eq('id', legacy.run_id).single()).seal_status).toBe('unsealed');
  const before = await business(legacy.business_id);
  expect((await decide(c, legacy.id, 'accept', '', true)).error?.code).toBe('22023');
  expect(must(await c.from('org_discovery_findings').select('status').eq('id', legacy.id).single()).status).toBe('pending');
  expect((await business(legacy.business_id))[legacy.field_key]).toBe(before[legacy.field_key]);
  expect(must(await c.from('org_discovery_reviews').select('id').eq('finding_id', legacy.id)).length).toBe(0);
});

test('approved-host boundary: only the fixed hosts are read; anything else is refused before a run exists', async () => {
  const b = await newBusiness(org2, 'Allowlist'); const url = site(); const host = new URL(url).hostname;
  // An address off the approved list is refused before anything is recorded or contacted.
  let p = { ...ports(url), approvedHosts: ['www.approved-elsewhere.com'] };
  expect(await go(org2, b, url, p)).toMatchObject({ status: 'failed', code: 'HOST_NOT_APPROVED' });
  expect(p.calls).toEqual({ resolve: 0, robots: 0, scrape: [], extract: 0 });
  expect((await runs(b)).length).toBe(0);
  // On the approved host, a page that ends up on another host is discarded and recorded.
  p = ports(url); p.approvedHosts = [host];
  const scrape = p.scrape; p.scrape = async (pageUrl) => ({ ...(await scrape(pageUrl)), requestedUrl: pageUrl, statusCode: 200, finalUrl: pageUrl.endsWith('/about') ? pageUrl.replace('www.', '') : pageUrl });
  const result = await go(org2, b, url, p);
  expect(result.status).toBe('completed');
  const stored = await run(result.runId);
  expect(stored.pages.map((x) => [x.kind, x.status])).toEqual([['home', 'read'], ['about', 'redirected_offsite'], ['pricing', 'read']]);
  expect(stored.seal.approved_hosts).toEqual([host]);
  expect(stored.seal.pages.find((x) => x.kind === 'about')).toMatchObject({ status: 'redirected_offsite', final_url: `${url.replace('www.', '')}/about` });
  expect((await findings(result.runId)).every((f) => !f.source_url.endsWith('/about'))).toBe(true);
});
