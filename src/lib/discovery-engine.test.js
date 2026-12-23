// In-memory engine failure and adapter tests. Deny all network access before importing runtime modules.
import { test, expect, afterAll } from 'bun:test';
const oldFetch = globalThis.fetch;
globalThis.fetch = () => { throw new Error('Real network is forbidden in discovery unit tests'); };
const { runDiscovery } = await import('./discovery.server');
const { discoveryMode, fixtureDiscoveryPorts, prepareLiveWebsiteReader, scrapeRequestBody } = await import('./discovery-providers.server');
const { LIVE_APPROVED_HOSTS, hostApproved, isPrivateAddress, validateWebsiteUrl } = await import('./discovery');
const { createHash } = await import('node:crypto');
const sha = (t) => createHash('sha256').update(t).digest('hex');
const at = { organizationId: '11111111-1111-4111-8111-111111111111', businessId: '22222222-2222-4222-8222-222222222222' };
const runId = '33333333-3333-4333-8333-333333333333';
function db(o = {}) {
  const calls = [];
  return { calls, async rpc(fn, args) {
    calls.push([fn, args]);
    if (fn === 'd1_start_discovery') return { data: { status: 'started', run_id: runId }, error: null };
    if (fn === 'd1_seal_progress') return { data: true, error: null };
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
  const c = db(); const result = await runDiscovery(c, at, 'https://www.synthetic-test.com/', fixtureDiscoveryPorts(), c);
  expect(result).toEqual({ status: 'completed', runId, findings: 8, discarded: 2 });
  const final = c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1];
  expect(final.p_usage).toMatchObject({ mode: 'fixture', scrape: { attempts: 3, pages: 3, credits: null, cost_status: 'unknown' }, ai: { model: 'fixture', calls: 1, input_tokens: null, output_tokens: null, cost_credits: null, cost_status: 'unknown' } });
});
test('provider failure and an accounting save failure remain independently visible', async () => {
  for (const opts of [{ finishFails: true }, { finishThrows: true }]) {
    const c = db(opts); const p = fixtureDiscoveryPorts(); p.extract = async () => { throw new Error('Mock AI failed'); };
    const result = await runDiscovery(c, at, 'https://www.synthetic-test.com/', p, c);
    expect(result).toMatchObject({ status: 'failed', code: 'AI_FAILED', accounting: 'not_saved' });
    expect(result.message).toContain('Usage could not be saved');
    const final = c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1];
    expect(final.p_usage.ai.calls).toBe(1);
    expect(final.p_findings).toEqual([]);
  }
});
test('malformed extraction preserves measured usage on the failed run', async () => {
  const c = db(); const p = fixtureDiscoveryPorts(); p.extract = async () => ({ text: 'not JSON', inputTokens: 4321, outputTokens: 234 });
  const result = await runDiscovery(c, at, 'https://www.synthetic-test.com/', p, c);
  expect(result).toMatchObject({ status: 'failed', code: 'AI_OUTPUT_INVALID', accounting: 'saved' });
  expect(c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1].p_usage.ai).toMatchObject({ calls: 1, input_tokens: 4321, output_tokens: 234 });
});

afterAll(() => { globalThis.fetch = oldFetch; });
test('input and output token ceilings fail closed and keep usage, with one AI call', async () => {
  for (const measured of [{ inputTokens: 30001, outputTokens: 5 }, { inputTokens: 100, outputTokens: 4097 }]) {
    const c = db(); const p = fixtureDiscoveryPorts(); let calls = 0;
    p.extract = async ({ maxOutputTokens, prompt }) => {
      calls++; expect(maxOutputTokens).toBe(4096); expect(prompt.length).toBeLessThan(28000);
      return { text: '{"findings":[]}', ...measured };
    };
    const result = await runDiscovery(c, at, 'https://www.synthetic-test.com/', p, c);
    expect(result).toMatchObject({ status: 'failed', code: 'USAGE_LIMIT', accounting: 'saved' });
    expect(calls).toBe(1);
    const stored = c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1];
    expect(stored.p_usage.ai).toMatchObject({ input_tokens: measured.inputTokens, output_tokens: measured.outputTokens });
    expect(stored.p_findings).toEqual([]);
  }
});

// ---- D4-A: provenance sealing ----
test('the signed-in person\'s client only starts a run; progress and the seal go through the server client', async () => {
  const user = db(), server = db();
  const result = await runDiscovery(user, at, 'https://www.synthetic-test.com/', fixtureDiscoveryPorts(), server);
  expect(result.status).toBe('completed');
  expect(user.calls.map(([fn]) => fn)).toEqual(['d1_start_discovery']);
  expect([...new Set(server.calls.map(([fn]) => fn))].sort()).toEqual(['d1_seal_discovery', 'd1_seal_progress']);
});
test('the seal records page identity, extraction metadata and outcome; each finding carries its page fingerprint', async () => {
  const c = db(); const p = fixtureDiscoveryPorts(); const pages = {};
  const scrape = p.scrape; p.scrape = async (url) => { const page = await scrape(url); pages[url] = page.markdown; return page; };
  const extract = p.extract; let answer; p.extract = async (input) => { answer = await extract(input); return { ...answer, finishReason: 'stop' }; };
  await runDiscovery(c, at, 'https://www.synthetic-test.com/', p, c);
  const final = c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1];
  expect(final.p_seal).toMatchObject({ v: 1, sealed_by: 'server', engine: 'discovery-engine/2', mode: 'fixture', origin: 'https://www.synthetic-test.com', requested_url: 'https://www.synthetic-test.com/', robots: 'found', outcome: { status: 'completed', code: null } });
  expect(final.p_seal.pages.map((x) => [x.kind, x.status, x.content_sha256 === sha(pages[x.url]), x.chars === pages[x.url].length, x.truncated])).toEqual([['home', 'read', true, true, false], ['about', 'read', true, true, false], ['pricing', 'read', true, true, false]]);
  expect(final.p_seal.extraction).toMatchObject({ model: 'fixture', schema: 'discovery-extraction/1', response_sha256: sha(answer.text), finish_reason: 'stop', max_output_tokens: 4096, returned: 10, kept: 8, discarded: 2, outcome: 'validated' });
  expect(final.p_seal.extraction.prompt_sha256).toMatch(/^[0-9a-f]{64}$/);
  const byUrl = Object.fromEntries(final.p_seal.pages.map((x) => [x.url, x.content_sha256]));
  expect(final.p_findings.length).toBe(8);
  expect(final.p_findings.every((f) => f.page_sha256 === byUrl[f.source_url])).toBe(true);
});
test('a failed run is still sealed with its outcome, and an answer cut off by the output limit is never parsed', async () => {
  const c = db(); const p = fixtureDiscoveryPorts(); p.extract = async () => ({ text: '{"findings":[', inputTokens: 900, outputTokens: 4096, finishReason: 'length' });
  expect(await runDiscovery(c, at, 'https://www.synthetic-test.com/', p, c)).toMatchObject({ status: 'failed', code: 'USAGE_LIMIT', accounting: 'saved' });
  const final = c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1];
  expect([final.p_status, final.p_findings, final.p_seal.outcome, final.p_seal.extraction.finish_reason]).toEqual(['failed', [], { status: 'failed', code: 'USAGE_LIMIT' }, 'length']);
  const d = db(); const q = fixtureDiscoveryPorts(); q.extract = async () => ({ text: '{"findings":[]}', inputTokens: 1, outputTokens: 1, finishReason: 'content_filter' });
  expect(await runDiscovery(d, at, 'https://www.synthetic-test.com/', q, d)).toMatchObject({ status: 'failed', code: 'AI_FAILED' });
});

// ---- D4-A: website security boundary ----
test('approved hosts are exact: no subdomains, look-alikes, ports, credentials or plain http', () => {
  expect([...LIVE_APPROVED_HOSTS]).toEqual(['www.fuur.ai', 'fuur.ai']);
  for (const ok of ['https://www.fuur.ai/', 'https://fuur.ai/pricing', 'https://WWW.FUUR.AI/about']) expect(hostApproved(ok, LIVE_APPROVED_HOSTS)).toBe(true);
  for (const bad of ['http://www.fuur.ai/', 'https://app.fuur.ai/', 'https://fuur.ai.evil.com/', 'https://evilfuur.ai/', 'https://www.fuur.ai:8443/', 'https://user:pw@www.fuur.ai/', 'https://www.fuur.ai.internal/',
    'https://127.0.0.1/', 'https://localhost/', 'https://169.254.169.254/', 'https://metadata.google.internal/', 'not a url', 'https://www.fuur.ai@evil.com/']) expect(hostApproved(bad, LIVE_APPROVED_HOSTS)).toBe(false);
});
test('loopback, private, link-local and cloud metadata addresses are all treated as private; internal names are refused', () => {
  for (const ip of ['127.0.0.1', '0.0.0.0', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '169.254.170.2', '100.100.100.200', '100.64.0.1', '::1', '::', 'fd00:ec2::254', 'fe80::1', '::ffff:169.254.169.254', '::ffff:10.0.0.1', '64:ff9b::a9fe:a9fe', 'not-an-ip', '999.1.1.1']) expect(isPrivateAddress(ip)).toBe(true);
  for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700:4700::1111']) expect(isPrivateAddress(ip)).toBe(false);
  for (const url of ['https://localhost/', 'https://metadata.google.internal/', 'https://169.254.169.254/latest/meta-data', 'https://[fd00:ec2::254]/', 'https://kubernetes.default.svc.cluster.local/', 'https://printer.lan/', 'https://2130706433/', 'https://0x7f000001/']) expect(validateWebsiteUrl(url).ok).toBe(false);
});
test('with an approved-host list, any other website is refused before a run exists; live mode without a list is refused', async () => {
  const c = db(); const p = { ...fixtureDiscoveryPorts(), approvedHosts: ['www.fuur.ai', 'fuur.ai'] };
  let touched = 0; for (const k of ['resolveHost', 'fetchRobots', 'scrape', 'extract']) p[k] = async () => { touched++; throw new Error('must not be called'); };
  for (const url of ['https://www.synthetic-test.com/', 'https://app.fuur.ai/', 'https://fuur.ai.evil.com/']) expect(await runDiscovery(c, at, url, p, c)).toMatchObject({ status: 'failed', code: 'HOST_NOT_APPROVED' });
  const live = { ...fixtureDiscoveryPorts(), mode: 'live' }; for (const k of ['resolveHost', 'fetchRobots', 'scrape', 'extract']) live[k] = async () => { touched++; throw new Error('must not be called'); };
  expect(await runDiscovery(c, at, 'https://www.synthetic-test.com/', live, c)).toMatchObject({ status: 'failed', code: 'NOT_ENABLED' });
  expect(await runDiscovery(c, at, 'https://www.synthetic-test.com/', { ...live, approvedHosts: [] }, c)).toMatchObject({ status: 'failed', code: 'NOT_ENABLED' });
  expect([c.calls.length, touched]).toEqual([0, 0]);
});
test('a name that starts resolving to a private address between the first check and the page read stops the run before the read', async () => {
  const c = db(); const p = fixtureDiscoveryPorts(); let lookups = 0, reads = 0;
  p.resolveHost = async () => (++lookups === 1 ? ['93.184.216.34'] : ['169.254.169.254']);
  const scrape = p.scrape; p.scrape = async (url) => { reads++; return scrape(url); };
  expect(await runDiscovery(c, at, 'https://www.synthetic-test.com/', p, c)).toMatchObject({ status: 'failed', code: 'UNSAFE_URL' });
  expect([lookups, reads]).toEqual([2, 0]);
  expect(c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1].p_findings).toEqual([]);
});
test('a page that ends up elsewhere, reports another address, or returns an error status is discarded and recorded', async () => {
  const cases = [
    [{ finalUrl: 'https://elsewhere.example.org/about' }, 'redirected_offsite'],
    [{ finalUrl: 'https://169.254.169.254/latest/meta-data' }, 'redirected_offsite'],
    [{ requestedUrl: 'https://www.synthetic-test.com/admin' }, 'identity_mismatch'],
    [{ statusCode: 404 }, 'http_error'], [{ statusCode: 302 }, 'http_error'],
  ];
  for (const [patch, status] of cases) {
    const c = db(); const p = fixtureDiscoveryPorts(); const scrape = p.scrape;
    p.scrape = async (url) => { const page = await scrape(url); return url.endsWith('/about') ? { ...page, requestedUrl: url, finalUrl: url, statusCode: 200, ...patch } : page; };
    expect((await runDiscovery(c, at, 'https://www.synthetic-test.com/', p, c)).status).toBe('completed');
    const final = c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1];
    expect(final.p_pages.find((x) => x.kind === 'about').status).toBe(status);
    expect(final.p_findings.some((f) => f.source_url.endsWith('/about'))).toBe(false);
    expect(final.p_usage.scrape).toMatchObject({ attempts: 3, pages: 2 }); // no retry after a discarded page
  }
  // The home page ending up off-site stops the whole run.
  const c = db(); const p = fixtureDiscoveryPorts(); const scrape = p.scrape; let ai = 0; p.extract = async () => { ai++; throw new Error('must not be called'); };
  p.scrape = async (url) => ({ ...(await scrape(url)), requestedUrl: url, finalUrl: 'https://login.elsewhere.example.org/', statusCode: 200 });
  expect(await runDiscovery(c, at, 'https://www.synthetic-test.com/', p, c)).toMatchObject({ status: 'failed', code: 'SCRAPE_FAILED' });
  expect(ai).toBe(0);
});

// ---- D4-A: the prepared Fuur.ai reader, exercised only against an in-memory transport. No request leaves this process. ----
function transport(o = {}) {
  const log = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const handler = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url); log.push({ url: url.href, init });
    if (url.hostname === 'cloudflare-dns.com') {
      const name = url.searchParams.get('name'), type = url.searchParams.get('type');
      const ips = (o.dns?.[name] ?? ['93.184.216.34']); return json({ Answer: type === 'A' ? ips.map((data) => ({ type: 1, data })) : [] });
    }
    if (url.pathname === '/robots.txt') { const r = o.robots?.[url.hostname]; if (!r) return new Response('User-agent: *\nDisallow: /admin\n', { status: 200 }); return new Response(r.body ?? '', { status: r.status, headers: r.location ? { location: r.location } : {} }); }
    if (url.href === 'https://api.firecrawl.dev/v2/scrape') { const body = JSON.parse(init.body); return o.scrape ? o.scrape(body, json) : json({ success: true, data: { markdown: `# Synthetic page\n\nSynthetic transport page for ${body.url}. It contains no real company information at all.`, links: ['https://www.fuur.ai/about', 'https://www.fuur.ai/pricing', 'https://app.fuur.ai/login', 'https://elsewhere.example.org/'], metadata: { sourceURL: body.url, url: body.url, statusCode: 200 } } }); }
    throw new Error(`Unexpected request to ${url.hostname}`);
  };
  return { log, handler };
}
async function withTransport(o, fn) {
  const before = globalThis.fetch, key = process.env.FIRECRAWL_API_KEY; const t = transport(o);
  globalThis.fetch = t.handler; process.env.FIRECRAWL_API_KEY = 'fc-unit-test-not-a-real-key';
  try { return await fn(t, await prepareLiveWebsiteReader()); } finally { globalThis.fetch = before; if (key === undefined) delete process.env.FIRECRAWL_API_KEY; else process.env.FIRECRAWL_API_KEY = key; }
}
test('prepared reader: fixed request options, approved hosts only, and the final address comes from the provider', async () => {
  expect(scrapeRequestBody('https://www.fuur.ai/')).toEqual({ url: 'https://www.fuur.ai/', formats: ['markdown', 'links'], onlyMainContent: true, maxAge: 0, storeInCache: false, proxy: 'basic', skipTlsVerification: false, blockAds: true, timeout: 30000 });
  await withTransport({}, async (t, reader) => {
    expect(reader.approvedHosts).toEqual(['www.fuur.ai', 'fuur.ai']);
    for (const url of ['https://app.fuur.ai/', 'https://www.synthetic-test.com/', 'https://169.254.169.254/', 'http://www.fuur.ai/']) await expect(reader.scrape(url)).rejects.toThrow('Address is not approved');
    expect(t.log.length).toBe(0); // nothing was sent for a refused address
    const page = await reader.scrape('https://www.fuur.ai/');
    expect([page.requestedUrl, page.finalUrl, page.statusCode]).toEqual(['https://www.fuur.ai/', 'https://www.fuur.ai/', 200]);
    expect(t.log.map((x) => x.url)).toEqual(['https://api.firecrawl.dev/v2/scrape']);
    expect(JSON.parse(t.log[0].init.body)).toEqual(scrapeRequestBody('https://www.fuur.ai/'));
    expect(t.log[0].init.headers.authorization).toBe('Bearer fc-unit-test-not-a-real-key');
  });
  await withTransport({ scrape: (body, json) => json({ success: true, data: { markdown: 'x'.repeat(80), links: [], metadata: { sourceURL: body.url, url: 'https://login.elsewhere.example.org/', statusCode: 200 } } }) }, async (_t, reader) => {
    expect((await reader.scrape('https://www.fuur.ai/')).finalUrl).toBe('https://login.elsewhere.example.org/'); // reported, for the engine to discard
  });
  for (const scrape of [(_b, json) => json({ success: true, data: { markdown: 'x'.repeat(80), metadata: { sourceURL: 'https://www.fuur.ai/' } } }), (_b, json) => json({ success: false, error: 'synthetic' }), (_b, json) => json({ error: 'Payment required' }, 402), (_b, json) => json({ error: 'Rate limited' }, 429)]) {
    await withTransport({ scrape }, async (_t, reader) => { await expect(reader.scrape('https://www.fuur.ai/')).rejects.toThrow(); });
  }
  // A gateway-style or missing key never produces a reader.
  const key = process.env.FIRECRAWL_API_KEY;
  try { process.env.FIRECRAWL_API_KEY = 'lovc_not_direct'; expect(await prepareLiveWebsiteReader()).toBeNull(); delete process.env.FIRECRAWL_API_KEY; expect(await prepareLiveWebsiteReader()).toBeNull(); }
  finally { if (key === undefined) delete process.env.FIRECRAWL_API_KEY; else process.env.FIRECRAWL_API_KEY = key; }
});
test('prepared reader: robots.txt redirects are followed by hand, only within the approved hosts and only to public addresses', async () => {
  await withTransport({}, async (t, reader) => {
    expect(await reader.fetchRobots('https://www.fuur.ai')).toEqual({ status: 'found', text: 'User-agent: *\nDisallow: /admin\n' });
    const sent = t.log.find((x) => x.url === 'https://www.fuur.ai/robots.txt'); expect(sent.init.redirect).toBe('manual');
    expect(await reader.fetchRobots('https://www.synthetic-test.com')).toEqual({ status: 'unavailable' });
    expect(t.log.some((x) => x.url.includes('synthetic-test.com/robots.txt'))).toBe(false);
  });
  await withTransport({ robots: { 'fuur.ai': { status: 301, location: 'https://www.fuur.ai/robots.txt' } } }, async (_t, reader) => { expect((await reader.fetchRobots('https://fuur.ai')).status).toBe('found'); });
  for (const location of ['https://elsewhere.example.org/robots.txt', 'https://app.fuur.ai/robots.txt', 'http://www.fuur.ai/robots.txt', 'https://169.254.169.254/robots.txt', 'https://www.fuur.ai/other.txt', '']) {
    await withTransport({ robots: { 'www.fuur.ai': { status: 302, location } } }, async (t, reader) => {
      expect(await reader.fetchRobots('https://www.fuur.ai')).toEqual({ status: 'unavailable' });
      expect(t.log.filter((x) => x.url.endsWith('/robots.txt')).length).toBe(1); // the redirect target was never requested
    });
  }
  await withTransport({ dns: { 'www.fuur.ai': ['10.0.0.7'] } }, async (t, reader) => {
    expect(await reader.fetchRobots('https://www.fuur.ai')).toEqual({ status: 'unavailable' });
    expect(t.log.some((x) => x.url.endsWith('/robots.txt'))).toBe(false); // a private address is never contacted
    expect(await reader.resolveHost('www.fuur.ai')).toEqual(['10.0.0.7']);
  });
  await withTransport({ robots: { 'www.fuur.ai': { status: 404 } } }, async (_t, reader) => { expect(await reader.fetchRobots('https://www.fuur.ai')).toEqual({ status: 'missing' }); });
  await withTransport({ robots: { 'www.fuur.ai': { status: 503 } } }, async (_t, reader) => { expect(await reader.fetchRobots('https://www.fuur.ai')).toEqual({ status: 'unavailable' }); });
});
test('prepared reader inside the engine (in-memory transport, mock analysis): three approved pages at most, off-list links ignored, result sealed', async () => {
  await withTransport({}, async (t, reader) => {
    const c = db();
    const ports = { ...reader, mode: 'live', model: 'mock-model', pricing: null, async extract() { return { text: JSON.stringify({ findings: [{ field: 'sector', value: 'Synthetic', evidence: 'It contains no real company information at all', source_url: 'https://www.fuur.ai/about', confidence: 0.5 }] }), inputTokens: 10, outputTokens: 5, finishReason: 'stop' }; } };
    const result = await runDiscovery(c, at, 'https://www.fuur.ai/', ports, c);
    expect(result).toMatchObject({ status: 'completed', findings: 1 });
    expect(c.calls[0][1].p_mode).toBe('live'); // only this in-memory database accepts it; the real one refuses live runs
    const reads = t.log.filter((x) => x.url === 'https://api.firecrawl.dev/v2/scrape').map((x) => JSON.parse(x.init.body).url);
    expect(reads).toEqual(['https://www.fuur.ai/', 'https://www.fuur.ai/about', 'https://www.fuur.ai/pricing']);
    const hosts = [...new Set(t.log.map((x) => new URL(x.url).hostname))].sort();
    expect(hosts).toEqual(['api.firecrawl.dev', 'cloudflare-dns.com', 'www.fuur.ai']); // www.fuur.ai here is the in-memory robots stub only
    const final = c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1];
    expect(final.p_seal).toMatchObject({ mode: 'live', approved_hosts: ['www.fuur.ai', 'fuur.ai'], robots: 'found' });
    expect(final.p_seal.pages.every((x) => x.status === 'read' && x.final_url === x.url && x.http_status === 200 && /^[0-9a-f]{64}$/.test(x.content_sha256))).toBe(true);
    expect(final.p_usage.scrape).toMatchObject({ attempts: 3, pages: 3, credits: 3, cost_status: 'estimated' });
  });
  // In live mode an analysis that does not report a normal finish (for example a stream that just stops) is never used.
  await withTransport({}, async (_t, reader) => {
    const c = db(); const ports = { ...reader, mode: 'live', model: 'mock-model', pricing: null, async extract() { return { text: '{"findings":[]}', inputTokens: null, outputTokens: null }; } };
    expect(await runDiscovery(c, at, 'https://www.fuur.ai/', ports, c)).toMatchObject({ status: 'failed', code: 'AI_FAILED' });
    expect(c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1].p_usage.ai).toMatchObject({ calls: 1, input_tokens: null, cost_status: 'unknown' });
  });
  // In live mode a page whose provider response does not identify itself is never used.
  await withTransport({}, async (_t, reader) => {
    const c = db(); const scrape = reader.scrape;
    const ports = { ...reader, mode: 'live', model: 'mock-model', pricing: null, scrape: async (url) => { const { markdown, links } = await scrape(url); return { markdown, links }; }, async extract() { throw new Error('must not be called'); } };
    expect(await runDiscovery(c, at, 'https://www.fuur.ai/', ports, c)).toMatchObject({ status: 'failed', code: 'SCRAPE_FAILED' });
    expect(c.calls.find(([fn]) => fn === 'd1_seal_discovery')[1].p_pages).toEqual([{ kind: 'home', url: 'https://www.fuur.ai/', status: 'identity_mismatch' }]);
  });
});
