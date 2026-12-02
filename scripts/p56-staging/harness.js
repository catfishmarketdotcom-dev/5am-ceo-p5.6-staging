// Manual-only staging harness. Never imported by the app. Run:
// P56_STAGING_OPT_IN=ycfgrzuiyebmnwksnekl bun scripts/p56-staging/harness.js
import { createClient } from '@supabase/supabase-js';
import { assertTarget, networkGuard, STAGING_REF, STAGING_MARKER_USER } from './safety.js';
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, anonKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
assertTarget(url, process.env.P56_STAGING_OPT_IN);
if (process.env.VITE_SUPABASE_PROJECT_ID !== STAGING_REF) throw new Error('staging_target_refused');
globalThis.fetch = networkGuard(url, globalThis.fetch.bind(globalThis));
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const svc = createClient(url, key, opts);
const run = `p56h${Date.now().toString(36)}`;
const results = []; const ids = { users: [], orgs: [] };
const rec = (name, pass, detail) => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`); };
const must = (r) => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.data; };
const rpc = (fn, args, c = svc) => c.rpc(fn, args);
async function user(tag) {
  const email = `${run}-${tag}@p56-staging.invalid`, password = crypto.randomUUID() + 'Aa1!';
  const u = must(await svc.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `P56 Synthetic ${tag}` } })).user;
  ids.users.push(u.id);
  const c = createClient(url, anonKey, opts); must(await c.auth.signInWithPassword({ email, password }));
  return { id: u.id, c };
}
async function org(tag, ownerId) {
  const o = must(await svc.from('organizations').insert({ name: `P56 Synthetic ${tag}`, slug: `${run}-${tag}` }).select().single());
  ids.orgs.push(o.id);
  must(await svc.from('organization_memberships').insert({ organization_id: o.id, user_id: ownerId, role: 'owner', status: 'active' }));
  return o.id;
}
const biz = async (orgId, userId, tag) => must(await svc.from('org_businesses').insert({ organization_id: orgId, user_id: userId, name: `P56 Synthetic biz ${tag}` }).select('id').single()).id;
const wf = async (orgId, bizId = null, kind = 'organisation') => must(await svc.from('automation_workflows').insert({ owner_kind: kind, organization_id: kind === 'platform' ? null : orgId, business_id: bizId, workflow_key: `${run}.${crypto.randomUUID().slice(0, 8)}`, name: 'P56 synthetic', trigger_event: 'task.created', provider: 'n8n', enabled: true }).select('id').single()).id;
async function delivery(orgId, bizId, wfId, extra = {}, evOrg = orgId, evBiz = bizId) {
  const ev = must(await svc.from('automation_events').insert({ event_type: 'task.created', organization_id: evOrg, business_id: evBiz, source: 'api', idempotency_key: `${run}-${crypto.randomUUID()}` }).select('id').single()).id;
  return svc.from('automation_deliveries').insert({ event_id: ev, workflow_id: wfId, organization_id: orgId, business_id: bizId, provider: 'n8n', delivery_generation: 'legacy', ...extra }).select().single();
}
const claimAll = async (n = 100) => must(await rpc('p56_claim', { p_generation: 'legacy', p_limit: n })).filter((d) => d.organization_id && ids.orgs.includes(d.organization_id));
async function main() {
  const marker = await svc.auth.admin.getUserById(STAGING_MARKER_USER);
  if (marker.error || marker.data?.user?.id !== STAGING_MARKER_USER) throw new Error('staging_identity_unverified');
  rec('backend identity verified by staging-only marker account', true);
  const before = must(await svc.from('automation_control').select('dispatch_mode').single());
  rec('control starts legacy', before.dispatch_mode === 'legacy', before);
  const owner = await user('owner'), viewer = await user('viewer'), outsider = await user('outsider');
  const A = await org('a', owner.id), B = await org('b', outsider.id);
  must(await svc.from('organization_memberships').insert({ organization_id: A, user_id: viewer.id, role: 'viewer', status: 'active' }));
  const BA = await biz(A, owner.id, 'a1'), BA2 = await biz(A, owner.id, 'a2'), BB = await biz(B, outsider.id, 'b1');
  const wA = await wf(A), wB = await wf(B), wBA = await wf(A, BA), wP = await wf(null, null, 'platform');
  // 1 claim + lease
  const d1 = must(await delivery(A, BA, wA));
  const c1 = (await claimAll()).find((d) => d.id === d1.id);
  const lease = c1 ? (new Date(c1.locked_until) - new Date(c1.started_at)) / 1000 : null;
  rec('claim leases a queued delivery for 600 s', !!c1 && c1.status === 'delivering' && Math.abs(lease - 600) < 1 && c1.attempt_count === 1, { lease });
  // 2 superseded token + success
  rec('wrong lease token is stale', must(await rpc('p56_finish', { p_id: d1.id, p_token: crypto.randomUUID(), p_ok: true, p_http: 200 })) === 'stale');
  rec('valid completion delivers', must(await rpc('p56_finish', { p_id: d1.id, p_token: c1.lease_token, p_ok: true, p_http: 200 })) === 'delivered');
  rec('repeat completion is stale', must(await rpc('p56_finish', { p_id: d1.id, p_token: c1.lease_token, p_ok: true, p_http: 200 })) === 'stale');
  // 3 concurrency: 10 deliveries, 20 racing claimers
  const batch = []; for (let i = 0; i < 10; i++) batch.push(must(await delivery(A, BA, wA)).id);
  const races = await Promise.all(Array.from({ length: 20 }, () => rpc('p56_claim', { p_generation: 'legacy', p_limit: 2 })));
  const got = races.flatMap((r) => must(r)).map((d) => d.id).filter((id) => batch.includes(id));
  rec('20 racing claimers: each delivery claimed exactly once', got.length === 10 && new Set(got).size === 10, { claimed: got.length, unique: new Set(got).size });
  // 4 failure, retry history, dead letter at 8
  const d2 = must(await delivery(A, BA, wA)); const states = [];
  for (let i = 0; i < 8; i++) {
    if (i) must(await svc.from('automation_deliveries').update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq('id', d2.id));
    const c = (await claimAll()).find((d) => d.id === d2.id); if (!c) { states.push('not_claimed'); break; }
    states.push(must(await rpc('p56_finish', { p_id: d2.id, p_token: c.lease_token, p_ok: false, p_http: 503, p_error: 'synthetic_rejection' })));
  }
  const att = must(await svc.from('automation_delivery_attempts').select('attempt_number,retry_decision').eq('delivery_id', d2.id).order('attempt_number'));
  const alerts = must(await svc.from('automation_alerts').select('kind').eq('delivery_id', d2.id));
  rec('7 failures retry then 8th dead-letters', states.slice(0, 7).every((s) => s === 'failed') && states[7] === 'dead', { states });
  rec('attempt history 1..8 append-only, last decision dead', att.length === 8 && att.every((a, i) => a.attempt_number === i + 1) && att[7].retry_decision === 'dead');
  rec('alerts: repeated_failures at 3 and delivery_dead', alerts.map((a) => a.kind).sort().join() === 'delivery_dead,repeated_failures');
  rec('dead delivery is not reclaimed', !(await claimAll()).some((d) => d.id === d2.id));
  const upd = await svc.from('automation_delivery_attempts').update({ outcome: 'succeeded' }).eq('delivery_id', d2.id);
  const att2 = must(await svc.from('automation_delivery_attempts').select('outcome').eq('delivery_id', d2.id));
  rec('attempt history cannot be rewritten', !!upd.error || att2.every((a) => a.outcome === 'failed'), { error: upd.error?.message });
  // 5 lease expiry -> held (simulate elapsed lease on synthetic row), late completion rejected
  const d3 = must(await delivery(A, BA, wA)); const c3 = (await claimAll()).find((d) => d.id === d3.id);
  must(await svc.from('automation_deliveries').update({ locked_until: new Date(Date.now() - 1000).toISOString() }).eq('id', d3.id));
  const exp = must(await rpc('p56_expire', {}));
  const late = must(await rpc('p56_finish', { p_id: d3.id, p_token: c3.lease_token, p_ok: true, p_http: 200 }));
  const r3 = must(await svc.from('automation_deliveries').select('status,held,hold_reason').eq('id', d3.id).single());
  rec('expired lease held as outcome_unknown; late success not accepted', exp >= 1 && r3.held && r3.hold_reason === 'outcome_unknown' && r3.status === 'delivering' && late !== 'delivered', { exp, late, r3 });
  rec('held delivery is not reclaimed', !(await claimAll()).some((d) => d.id === d3.id));
  // 6 tenant isolation
  const xs = await delivery(A, BA, wA, {}, B, BB); rec('delivery claiming org A for an org B event rejected', !!xs.error, xs.error?.message);
  const xb = await delivery(A, BA2, wBA); rec('business workflow refuses another business event', !!xb.error, xb.error?.message);
  const xo = await delivery(B, BB, wA); rec('org A workflow refuses org B event', !!xo.error, xo.error?.message);
  const xp = await delivery(A, BA, wP); rec('platform workflow without opt-in refused', !!xp.error, xp.error?.message);
  must(await svc.from('automation_workflow_opt_ins').insert({ workflow_id: wP, organization_id: A, business_id: BA }));
  const op = await delivery(A, BA, wP); rec('platform workflow with exact opt-in accepted', !op.error, op.error?.message);
  const op2 = await delivery(A, BA2, wP); rec('opt-in does not extend to sibling business', !!op2.error);
  // 7 recovery permissions (real signed-in synthetic users)
  const rv = await rpc('p56_recover', { p_id: d3.id, p_org: A, p_business: BA, p_action: 'confirm', p_note: 'synthetic staging check', p_evidence: 'synthetic receiver evidence' }, viewer.c);
  rec('viewer cannot recover', rv.error?.code === '42501', rv.error?.message);
  const d4 = must(await delivery(A, BA, wA, { status: 'failed' }));
  const ro = await rpc('p56_recover', { p_id: d4.id, p_org: A, p_business: BA, p_action: 'confirm', p_note: 'synthetic staging check', p_evidence: 'synthetic receiver evidence' }, outsider.c);
  rec('non-member (other organisation owner) naming org A cannot recover', ro.error?.code === '42501', { data: ro.data, err: ro.error?.message, code: ro.error?.code });
  const rw = await rpc('p56_recover', { p_id: d3.id, p_org: A, p_business: BA2, p_action: 'confirm', p_note: 'synthetic staging check', p_evidence: 'synthetic receiver evidence' }, owner.c);
  rec('owner with wrong business rejected', rw.error?.code === '42501', rw.error?.message);
  const re = await rpc('p56_recover', { p_id: d3.id, p_org: A, p_business: BA, p_action: 'replay', p_note: 'synthetic staging check' }, owner.c);
  rec('held delivery needs evidence', !!re.error, { data: re.data, err: re.error?.message });
  const rr = await rpc('p56_recover', { p_id: d3.id, p_org: A, p_business: BA, p_action: 'replay', p_note: 'synthetic staging check', p_evidence: 'synthetic receiver evidence' }, owner.c);
  const rr2 = await rpc('p56_recover', { p_id: d3.id, p_org: A, p_business: BA, p_action: 'replay', p_note: 'synthetic staging check', p_evidence: 'synthetic receiver evidence' }, owner.c);
  rec('owner replay requested once; second is already_requested', rr.data === 'replay_requested' && rr2.data === 'already_requested', { a: rr.data ?? rr.error?.message, b: rr2.data ?? rr2.error?.message });
  // replay of dead delivery appends attempt 9
  must(await rpc('p56_recover', { p_id: d2.id, p_org: A, p_business: BA, p_action: 'replay', p_note: 'synthetic staging check' }, owner.c));
  const rc = await Promise.all(Array.from({ length: 10 }, () => rpc('p56_claim', { p_generation: 'legacy', p_limit: 5 })));
  const rclaims = rc.flatMap((r) => must(r)).filter((d) => d.id === d2.id);
  if (rclaims[0]) must(await rpc('p56_finish', { p_id: d2.id, p_token: rclaims[0].lease_token, p_ok: true, p_http: 200 }));
  const att3 = must(await svc.from('automation_delivery_attempts').select('attempt_number,source').eq('delivery_id', d2.id).order('attempt_number'));
  rec('dead replay: one concurrent claim, attempt 9 appended as replay', rclaims.length === 1 && att3.length === 9 && att3[8].source === 'replay', { claims: rclaims.length, attempts: att3.length });
  // 8 inbound held while legacy
  const ib = must(await rpc('p56_inbound', { p_hash: 'x'.repeat(64), p_action: 'tasks.create', p_key: `${run}-k1`, p_fingerprint: 'a'.repeat(64), p_body: { title: 'never' } }));
  rec('inbound refuses side effects while legacy (503 canonical_inactive)', ib.status === 503, ib);
  // 9 anon denied
  const anon = createClient(url, anonKey, opts);
  const an = await Promise.all(['p56_claim', 'p56_expire', 'p56_cleanup'].map((f) => rpc(f, f === 'p56_claim' ? { p_generation: 'legacy' } : {}, anon)));
  rec('anon cannot call service functions', an.every((r) => r.error), an.map((r) => r.error?.code));
  const after = must(await svc.from('automation_control').select('dispatch_mode').single());
  rec('control still legacy', after.dispatch_mode === 'legacy');
}
async function cleanup() {
  const orgs = ids.orgs;
  if (orgs.length) {
    const del = await svc.from('automation_deliveries').select('id').in('organization_id', orgs);
    const dids = (del.data || []).map((d) => d.id);
    for (const [t, col, vals] of [['automation_recovery_audit', 'delivery_id', dids], ['automation_alerts', 'delivery_id', dids], ['automation_workflow_opt_ins', 'organization_id', orgs], ['automation_deliveries', 'organization_id', orgs], ['automation_events', 'organization_id', orgs], ['automation_workflows', 'organization_id', orgs], ['org_businesses', 'organization_id', orgs], ['organization_memberships', 'organization_id', orgs], ['organizations', 'id', orgs]]) {
      if (vals.length) { const r = await svc.from(t).delete().in(col, vals); if (r.error) console.log('CLEANUP_NOTE', t, r.error.message); }
    }
    const r = await svc.from('automation_workflows').delete().like('workflow_key', `${run}.%`); if (r.error) console.log('CLEANUP_NOTE platform wf', r.error.message);
  }
  for (const id of ids.users) { const r = await svc.auth.admin.deleteUser(id); if (r.error) console.log('CLEANUP_NOTE user', r.error.message); }
}
try { await main(); } catch (e) { rec('harness aborted', false, String(e.message || e)); }
finally { await cleanup(); console.log(JSON.stringify({ run, ref: STAGING_REF, pass: results.filter((r) => r.pass).length, fail: results.filter((r) => !r.pass).length })); }
