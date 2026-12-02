// Manual-only staging harness. Never imported by the app. Run:
// P56_STAGING_OPT_IN=ycfgrzuiyebmnwksnekl bun scripts/p56-staging/harness.js
// The full run waits for one real 600-second lease to expire.
import { createClient } from '@supabase/supabase-js';
import { assertTarget, networkGuard, STAGING_REF, STAGING_MARKER_USER } from './safety.js';
import { sha256Hex, verifyDelivery } from '../../src/lib/automation-signing';
import { sendSigned, recordSend } from '../../src/lib/automation/transport.server';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
assertTarget(url, process.env.P56_STAGING_OPT_IN);
if (process.env.VITE_SUPABASE_PROJECT_ID !== STAGING_REF) throw new Error('staging_target_refused');
if (!key || !anonKey) throw new Error('staging_credentials_missing');
const allowedOrigins = new Set();
globalThis.fetch = networkGuard(url, globalThis.fetch.bind(globalThis), allowedOrigins);
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const svc = createClient(url, key, opts);
const run = `p56h${Date.now().toString(36)}`;
const results = [];
const ids = { users: [], orgs: [] };
const rec = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
};
const must = (r) => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.data; };
const rpc = (fn, args, c = svc) => c.rpc(fn, args);
const count = async (table) => {
  const r = await svc.from(table).select('*', { count: 'exact', head: true });
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.count ?? 0;
};

async function user(tag) {
  const email = `${run}-${tag}@p56-staging.invalid`;
  const password = crypto.randomUUID() + 'Aa1!';
  const u = must(await svc.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `P56 Synthetic ${tag}` } })).user;
  ids.users.push(u.id);
  const c = createClient(url, anonKey, opts);
  must(await c.auth.signInWithPassword({ email, password }));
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
const recovery = (client, id, orgId, businessId, action = 'dismiss') => rpc('p56_recover', { p_id: id, p_org: orgId, p_business: businessId, p_action: action, p_note: 'synthetic staging regression', p_evidence: 'synthetic receiver evidence' }, client);
const denied = (r) => r.error?.code === '42501';

async function main() {
  const marker = await svc.auth.admin.getUserById(STAGING_MARKER_USER);
  if (marker.error || marker.data?.user?.id !== STAGING_MARKER_USER) throw new Error('staging_identity_unverified');
  rec('backend identity verified by staging-only marker account', true);
  const before = must(await svc.from('automation_control').select('dispatch_mode,updated_at,updated_reason').single());
  rec('existing staging dispatch configuration recorded as legacy', before.dispatch_mode === 'legacy', before);
  if (before.dispatch_mode !== 'legacy') throw new Error('staging_not_legacy');
  const isolation = {
    serviceCredentials: await count('n8n_service_credentials'),
    n8nWorkflows: await count('n8n_workflows'),
    deliveries: await count('automation_deliveries'),
    events: await count('automation_events'),
  };
  rec('no existing staging service credentials or operational queue data', Object.values(isolation).every((n) => n === 0), isolation);
  const operationalConfigAbsent = ['N8N_API_KEY', 'N8N_BASE_URL', 'AUTOMATION_SIGNING_KEYS', 'AUTOMATION_SIGNING_ACTIVE_KEY'].every((name) => !process.env[name]);
  rec('production operational endpoints and signing configuration absent', operationalConfigAbsent);

  const owner = await user('owner');
  const viewer = await user('viewer');
  const ownerB = await user('owner-b');
  const noMembership = await user('no-membership');
  const platformAdmin = await user('platform-admin');
  const A = await org('a', owner.id);
  const B = await org('b', ownerB.id);
  must(await svc.from('organization_memberships').insert({ organization_id: A, user_id: viewer.id, role: 'viewer', status: 'active' }));
  must(await svc.from('user_roles').insert({ user_id: platformAdmin.id, role: 'admin' }));
  const BA = await biz(A, owner.id, 'a1');
  const BA2 = await biz(A, owner.id, 'a2');
  const BB = await biz(B, ownerB.id, 'b1');
  const wA = await wf(A);
  const wB = await wf(B);
  const wBA = await wf(A, BA);
  const wP = await wf(null, null, 'platform');

  const d1 = must(await delivery(A, BA, wA));
  const c1 = (await claimAll()).find((d) => d.id === d1.id);
  const lease = c1 ? (new Date(c1.locked_until) - new Date(c1.started_at)) / 1000 : null;
  rec('claim leases a queued delivery for 600 s', !!c1 && c1.status === 'delivering' && Math.abs(lease - 600) < 1 && c1.attempt_count === 1, { lease });
  rec('wrong lease token is stale', must(await rpc('p56_finish', { p_id: d1.id, p_token: crypto.randomUUID(), p_ok: true, p_http: 200 })) === 'stale');
  rec('valid completion delivers', must(await rpc('p56_finish', { p_id: d1.id, p_token: c1.lease_token, p_ok: true, p_http: 200 })) === 'delivered');
  rec('repeat completion is stale', must(await rpc('p56_finish', { p_id: d1.id, p_token: c1.lease_token, p_ok: true, p_http: 200 })) === 'stale');

  const batch = [];
  for (let i = 0; i < 10; i++) batch.push(must(await delivery(A, BA, wA)).id);
  const races = await Promise.all(Array.from({ length: 20 }, () => rpc('p56_claim', { p_generation: 'legacy', p_limit: 2 })));
  const raceClaims = races.flatMap((r) => must(r)).filter((d) => batch.includes(d.id));
  rec('20 racing claimers: each delivery claimed exactly once', raceClaims.length === 10 && new Set(raceClaims.map((d) => d.id)).size === 10, { claimed: raceClaims.length, unique: new Set(raceClaims.map((d) => d.id)).size });
  for (const d of raceClaims) must(await rpc('p56_finish', { p_id: d.id, p_token: d.lease_token, p_ok: true, p_http: 200 }));

  const d2 = must(await delivery(A, BA, wA));
  const states = [];
  for (let i = 0; i < 8; i++) {
    if (i) must(await svc.from('automation_deliveries').update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() }).eq('id', d2.id));
    const c = (await claimAll()).find((d) => d.id === d2.id);
    if (!c) { states.push('not_claimed'); break; }
    states.push(must(await rpc('p56_finish', { p_id: d2.id, p_token: c.lease_token, p_ok: false, p_http: 503, p_error: 'synthetic_rejection' })));
  }
  const att = must(await svc.from('automation_delivery_attempts').select('attempt_number,retry_decision').eq('delivery_id', d2.id).order('attempt_number'));
  const alerts = must(await svc.from('automation_alerts').select('kind').eq('delivery_id', d2.id));
  rec('7 failures retry then 8th dead-letters', states.slice(0, 7).every((s) => s === 'failed') && states[7] === 'dead', { states });
  rec('attempt history 1..8 append-only, last decision dead', att.length === 8 && att.every((a, i) => a.attempt_number === i + 1) && att[7]?.retry_decision === 'dead');
  rec('alerts: repeated_failures at 3 and delivery_dead', alerts.map((a) => a.kind).sort().join() === 'delivery_dead,repeated_failures');
  rec('dead delivery is not reclaimed', !(await claimAll()).some((d) => d.id === d2.id));
  const upd = await svc.from('automation_delivery_attempts').update({ outcome: 'succeeded' }).eq('delivery_id', d2.id);
  const att2 = must(await svc.from('automation_delivery_attempts').select('outcome').eq('delivery_id', d2.id));
  rec('attempt history cannot be rewritten', !!upd.error || att2.every((a) => a.outcome === 'failed'), { error: upd.error?.message });

  const d3 = must(await delivery(A, BA, wA));
  const c3 = (await claimAll()).find((d) => d.id === d3.id);
  must(await svc.from('automation_deliveries').update({ locked_until: new Date(Date.now() - 1000).toISOString() }).eq('id', d3.id));
  const exp = must(await rpc('p56_expire', {}));
  const late = must(await rpc('p56_finish', { p_id: d3.id, p_token: c3.lease_token, p_ok: true, p_http: 200 }));
  const r3 = must(await svc.from('automation_deliveries').select('status,held,hold_reason').eq('id', d3.id).single());
  rec('simulated expired lease held; late success not accepted', exp >= 1 && r3.held && r3.hold_reason === 'outcome_unknown' && r3.status === 'delivering' && late !== 'delivered', { exp, late, r3 });
  rec('held delivery is not reclaimed', !(await claimAll()).some((d) => d.id === d3.id));

  const xs = await delivery(A, BA, wA, {}, B, BB);
  rec('delivery claiming org A for an org B event rejected', !!xs.error, xs.error?.message);
  const xb = await delivery(A, BA2, wBA);
  rec('business workflow refuses another business event', !!xb.error, xb.error?.message);
  const xo = await delivery(B, BB, wA);
  rec('org A workflow refuses org B event', !!xo.error, xo.error?.message);
  const xp = await delivery(A, BA, wP);
  rec('platform workflow without opt-in refused', !!xp.error, xp.error?.message);
  must(await svc.from('automation_workflow_opt_ins').insert({ workflow_id: wP, organization_id: A, business_id: BA }));
  const op = await delivery(A, BA, wP);
  rec('platform workflow with exact opt-in accepted', !op.error, op.error?.message);
  const op2 = await delivery(A, BA2, wP);
  rec('opt-in does not extend to sibling business', !!op2.error);

  const d4 = must(await delivery(A, BA, wA, { status: 'failed' }));
  const dB = must(await delivery(B, BB, wB, { status: 'failed' }));
  const aToB = await recovery(owner.c, dB.id, B, BB);
  rec('organisation A owner cannot recover organisation B delivery', denied(aToB), { code: aToB.error?.code, data: aToB.data });
  const bToA = await recovery(ownerB.c, d4.id, A, BA);
  rec('organisation B owner cannot recover organisation A delivery', denied(bToA), { code: bToA.error?.code, data: bToA.data });
  const outsider = await recovery(noMembership.c, d4.id, A, BA);
  rec('authenticated outsider with no membership cannot recover', denied(outsider), { code: outsider.error?.code, data: outsider.data });
  const viewerResult = await recovery(viewer.c, d4.id, A, BA, 'replay');
  rec('viewer cannot recover', denied(viewerResult), viewerResult.error?.message);
  const wrongBusiness = await recovery(owner.c, d4.id, A, BA2);
  rec('owner with wrong business rejected', denied(wrongBusiness), wrongBusiness.error?.message);
  const adminResult = await recovery(platformAdmin.c, d4.id, A, BA, 'confirm');
  rec('authorised platform admin can recover', adminResult.data === 'resolved', { data: adminResult.data, error: adminResult.error?.message });
  const anon = createClient(url, anonKey, opts);
  const signedOut = await recovery(anon, d4.id, A, BA);
  rec('signed-out recovery rejected', !!signedOut.error, { code: signedOut.error?.code });

  const noEvidence = await rpc('p56_recover', { p_id: d3.id, p_org: A, p_business: BA, p_action: 'replay', p_note: 'synthetic staging check' }, owner.c);
  rec('held delivery needs evidence', !!noEvidence.error, { data: noEvidence.data, err: noEvidence.error?.message });
  const replay1 = await rpc('p56_recover', { p_id: d3.id, p_org: A, p_business: BA, p_action: 'replay', p_note: 'synthetic staging check', p_evidence: 'synthetic receiver evidence' }, owner.c);
  const replay2 = await rpc('p56_recover', { p_id: d3.id, p_org: A, p_business: BA, p_action: 'replay', p_note: 'synthetic staging check', p_evidence: 'synthetic receiver evidence' }, owner.c);
  rec('owner replay requested once; second is already_requested', replay1.data === 'replay_requested' && replay2.data === 'already_requested', { a: replay1.data ?? replay1.error?.message, b: replay2.data ?? replay2.error?.message });
  must(await rpc('p56_recover', { p_id: d2.id, p_org: A, p_business: BA, p_action: 'replay', p_note: 'synthetic staging check' }, owner.c));
  const replayClaims = await Promise.all(Array.from({ length: 10 }, () => rpc('p56_claim', { p_generation: 'legacy', p_limit: 5 })));
  const claimedReplay = replayClaims.flatMap((r) => must(r)).filter((d) => d.id === d2.id);
  if (claimedReplay[0]) must(await rpc('p56_finish', { p_id: d2.id, p_token: claimedReplay[0].lease_token, p_ok: true, p_http: 200 }));
  const replayAttempts = must(await svc.from('automation_delivery_attempts').select('attempt_number,source').eq('delivery_id', d2.id).order('attempt_number'));
  rec('dead replay: one concurrent claim, attempt 9 appended as replay', claimedReplay.length === 1 && replayAttempts.length === 9 && replayAttempts[8]?.source === 'replay', { claims: claimedReplay.length, attempts: replayAttempts.length });

  const ib = must(await rpc('p56_inbound', { p_hash: 'x'.repeat(64), p_action: 'tasks.create', p_key: `${run}-k1`, p_fingerprint: 'a'.repeat(64), p_body: { title: 'never' } }));
  rec('inbound refuses side effects while legacy (503 canonical_inactive)', ib.status === 503, ib);
  const an = await Promise.all(['p56_claim', 'p56_expire', 'p56_cleanup'].map((f) => rpc(f, f === 'p56_claim' ? { p_generation: 'legacy' } : {}, anon)));
  rec('anon cannot call service functions', an.every((r) => r.error), an.map((r) => r.error?.code));

  const signingKeyId = `${run}-key`;
  const signingSecret = `staging-only-${crypto.randomUUID()}-${crypto.randomUUID()}`;
  rec('staging-only signing key and synthetic receiver fixture prepared', signingKeyId.startsWith(run) && signingSecret.length >= 32, { keyId: signingKeyId });
  const dSigned = must(await delivery(A, BA, wA));
  const signedClaim = (await claimAll()).find((d) => d.id === dSigned.id);
  let accepted = 0;
  let bodySeen = '';
  const receiver = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    bodySeen = await req.text();
    const verified = await verifyDelivery({ body: bodySeen, headers: Object.fromEntries(req.headers), keys: { [signingKeyId]: signingSecret } });
    if (verified.ok) accepted++;
    return new Response('', { status: verified.ok ? 200 : 401 });
  } });
  const receiverOrigin = `http://127.0.0.1:${receiver.port}`;
  allowedOrigins.add(receiverOrigin);
  try {
    const sent = await sendSigned({ url: receiverOrigin, body: { z: 2, a: 1 }, eventId: dSigned.event_id, deliveryId: dSigned.id, signing: { keyId: signingKeyId, secret: signingSecret } });
    const finished = await recordSend({ rpc: (name, args) => rpc(name, args) }, signedClaim, sent);
    const signedAttempt = must(await svc.from('automation_delivery_attempts').select('signing_key_id,http_status,outcome').eq('delivery_id', dSigned.id).single());
    rec('signed sender/receiver accepts exact raw body and records delivery', sent.ok && accepted === 1 && bodySeen === '{"a":1,"z":2}' && finished === 'delivered' && signedAttempt.signing_key_id === signingKeyId && signedAttempt.http_status === 200 && signedAttempt.outcome === 'succeeded', { accepted, bodySeen, finished, signedAttempt });
  } finally {
    receiver.stop(true);
    allowedOrigins.delete(receiverOrigin);
  }
  let externalRefused = false;
  try { await fetch('https://receiver.invalid/webhook'); } catch (e) { externalRefused = String(e).includes('external_network_refused'); }
  rec('receiver removed; external operational services remain unreachable', externalRefused);

  const dRealtime = must(await delivery(A, BA, wA));
  const realtimeClaim = (await claimAll()).find((d) => d.id === dRealtime.id);
  const waitMs = Math.max(0, new Date(realtimeClaim.locked_until).getTime() - Date.now() + 1500);
  console.log(`WAIT real-time lease expiry — ${Math.ceil(waitMs / 1000)} seconds; no sender is running`);
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  const realtimeExpired = must(await rpc('p56_expire', {}));
  const realtimeLate = must(await rpc('p56_finish', { p_id: dRealtime.id, p_token: realtimeClaim.lease_token, p_ok: true, p_http: 200 }));
  const realtimeRow = must(await svc.from('automation_deliveries').select('status,held,hold_reason,locked_until').eq('id', dRealtime.id).single());
  rec('real wall-clock 600-second lease expires to outcome_unknown; late success rejected', realtimeExpired >= 1 && realtimeRow.held && realtimeRow.hold_reason === 'outcome_unknown' && realtimeLate === 'outcome_unknown', { waitSeconds: Math.ceil(waitMs / 1000), realtimeExpired, realtimeLate, realtimeRow });

  const inFlight = await svc.from('automation_deliveries').select('id', { count: 'exact', head: true }).eq('status', 'delivering').eq('held', false);
  rec('no unclassified in-flight delivery before candidate switch', inFlight.count === 0, { count: inFlight.count });
  if (inFlight.count !== 0) throw new Error('candidate_switch_blocked_by_in_flight');
  const canonical = must(await svc.from('automation_control').update({ dispatch_mode: 'canonical', updated_reason: `${run} approved isolated inbound testing` }).eq('id', true).select('dispatch_mode,updated_reason').single());
  rec('staging temporarily switched to candidate dispatch', canonical.dispatch_mode === 'canonical', canonical);

  const inboundToken = `p56-synthetic-${crypto.randomUUID()}-${crypto.randomUUID()}`;
  const tokenHash = await sha256Hex(inboundToken);
  const credential = must(await svc.from('n8n_service_credentials').insert({ name: `P56 synthetic ${run}`, organization_id: A, business_id: BA, scopes: ['tasks:write'], token_hash: tokenHash, token_prefix: run, expires_at: new Date(Date.now() + 3600000).toISOString(), created_by: owner.id }).select('id').single());
  const inbound = (keyValue, body, fingerprint) => rpc('p56_inbound', { p_hash: tokenHash, p_action: 'tasks.create', p_key: keyValue, p_fingerprint: fingerprint, p_body: body });

  const duplicateBody = { business_id: BA, title: `${run} duplicate`, priority: 3 };
  const duplicateFingerprint = await sha256Hex(JSON.stringify(duplicateBody));
  const first = must(await inbound(`${run}-duplicate`, duplicateBody, duplicateFingerprint));
  const second = must(await inbound(`${run}-duplicate`, duplicateBody, duplicateFingerprint));
  const duplicateTasks = await svc.from('org_tasks').select('id', { count: 'exact', head: true }).eq('title', duplicateBody.title);
  rec('duplicate inbound requests replay the same 201 response and create one task', first.status === 201 && first.replayed === false && second.status === 201 && second.replayed === true && first.body.id === second.body.id && duplicateTasks.count === 1, { first, second, tasks: duplicateTasks.count });

  const conflictBody = { ...duplicateBody, title: `${run} conflict` };
  const conflict = must(await inbound(`${run}-duplicate`, conflictBody, await sha256Hex(JSON.stringify(conflictBody))));
  const conflictTasks = await svc.from('org_tasks').select('id', { count: 'exact', head: true }).eq('title', conflictBody.title);
  rec('same key with conflicting payload returns 409 without side effects', conflict.status === 409 && conflict.body.error === 'idempotency_conflict' && conflictTasks.count === 0, { conflict, tasks: conflictTasks.count });

  const concurrentBody = { business_id: BA, title: `${run} concurrent`, priority: 3 };
  const concurrentFingerprint = await sha256Hex(JSON.stringify(concurrentBody));
  const concurrent = (await Promise.all(Array.from({ length: 20 }, () => inbound(`${run}-concurrent`, concurrentBody, concurrentFingerprint)))).map(must);
  const concurrentTasks = await svc.from('org_tasks').select('id', { count: 'exact', head: true }).eq('title', concurrentBody.title);
  rec('20 concurrent duplicate requests create one task and replay one resource ID', concurrent.every((r) => r.status === 201) && new Set(concurrent.map((r) => r.body.id)).size === 1 && concurrent.filter((r) => r.replayed === false).length === 1 && concurrentTasks.count === 1, { responses: concurrent.length, resourceIds: new Set(concurrent.map((r) => r.body.id)).size, initial: concurrent.filter((r) => r.replayed === false).length, tasks: concurrentTasks.count });

  const rollbackBody = { business_id: BA, title: `${run} rollback`, priority: 99 }; // SUPERSEDED: not a real failure in staging; see scripts/p56-staging/rollback.js
  const rollback = await inbound(`${run}-rollback`, rollbackBody, await sha256Hex(JSON.stringify(rollbackBody)));
  const rollbackTasks = await svc.from('org_tasks').select('id', { count: 'exact', head: true }).eq('title', rollbackBody.title);
  const rollbackKeys = await svc.from('automation_idempotency_keys').select('id', { count: 'exact', head: true }).eq('credential_id', credential.id).eq('idem_key', `${run}-rollback`);
  rec('failed processing rolls back task and idempotency key atomically', !!rollback.error && rollbackTasks.count === 0 && rollbackKeys.count === 0, { error: rollback.error?.message, tasks: rollbackTasks.count, keys: rollbackKeys.count });

  const restored = must(await svc.from('automation_control').update({ dispatch_mode: 'legacy', updated_reason: `${run} candidate tests complete; legacy restored` }).eq('id', true).select('dispatch_mode,updated_reason').single());
  rec('staging restored to legacy after candidate tests', restored.dispatch_mode === 'legacy', restored);
}

async function cleanup() {
  const orgs = ids.orgs;
  if (orgs.length) {
    const del = await svc.from('automation_deliveries').select('id').in('organization_id', orgs);
    const dids = (del.data || []).map((d) => d.id);
    const steps = [
      ['automation_recovery_audit', 'delivery_id', dids],
      ['automation_alerts', 'delivery_id', dids],
      ['automation_workflow_opt_ins', 'organization_id', orgs],
      ['automation_idempotency_keys', 'organization_id', orgs],
      ['automation_deliveries', 'organization_id', orgs],
      ['automation_workflow_runs', 'organization_id', orgs],
      ['automation_events', 'organization_id', orgs],
      ['n8n_workflow_executions', 'organization_id', orgs],
      ['n8n_events', 'organization_id', orgs],
      ['org_tasks', 'organization_id', orgs],
      ['org_opportunities', 'organization_id', orgs],
      ['n8n_service_credentials', 'organization_id', orgs],
      ['org_businesses', 'organization_id', orgs],
      ['organization_memberships', 'organization_id', orgs],
      ['organizations', 'id', orgs],
    ];
    for (const [table, column, values] of steps) {
      if (values.length) {
        const r = await svc.from(table).delete().in(column, values);
        if (r.error) console.log('CLEANUP_NOTE', table, r.error.message);
      }
    }
    const r = await svc.from('automation_workflows').delete().like('workflow_key', `${run}.%`);
    if (r.error) console.log('CLEANUP_NOTE platform workflow', r.error.message);
  }
  for (const id of ids.users) {
    const r = await svc.auth.admin.deleteUser(id);
    if (r.error) console.log('CLEANUP_NOTE user', r.error.message);
  }
}

async function verifyFinalState() {
  const control = must(await svc.from('automation_control').select('dispatch_mode').single());
  rec('final dispatch mode is legacy', control.dispatch_mode === 'legacy', control);
  const tables = ['organizations', 'org_businesses', 'org_tasks', 'org_opportunities', 'organization_memberships', 'automation_deliveries', 'automation_delivery_attempts', 'automation_events', 'automation_workflows', 'automation_recovery_audit', 'automation_alerts', 'automation_idempotency_keys', 'n8n_service_credentials', 'n8n_events', 'n8n_workflow_executions', 'n8n_workflows'];
  const counts = Object.fromEntries(await Promise.all(tables.map(async (table) => [table, await count(table)])));
  rec('all synthetic organisations, credentials, tasks and automation records removed', Object.values(counts).every((n) => n === 0), counts);
  const users = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const marker = await svc.auth.admin.getUserById(STAGING_MARKER_USER);
  const profile = must(await svc.from('profiles').select('id,full_name').eq('id', STAGING_MARKER_USER).maybeSingle());
  const roles = await svc.from('user_roles').select('role', { count: 'exact', head: true }).eq('user_id', STAGING_MARKER_USER);
  const markerUser = marker.data?.user;
  rec('original staging account and profile preserved, unconfirmed and without roles', !users.error && users.data.users.length === 1 && markerUser?.id === STAGING_MARKER_USER && !markerUser.email_confirmed_at && profile?.full_name === 'P56 Synthetic Owner' && roles.count === 0, { authUsers: users.data?.users?.length, profile, roles: roles.count });
}

try { await main(); } catch (e) { rec('harness aborted', false, String(e.message || e)); }
finally {
  if (ids.orgs.length) {
    await svc.from('automation_deliveries').update({ held: true, hold_reason: 'outcome_unknown' }).in('organization_id', ids.orgs).eq('status', 'delivering').eq('held', false);
  }
  const restore = await svc.from('automation_control').update({ dispatch_mode: 'legacy', updated_reason: `${run} finally-block legacy restoration` }).eq('id', true).select('dispatch_mode').single();
  rec('finally-block legacy restoration', restore.data?.dispatch_mode === 'legacy' && !restore.error, { data: restore.data, error: restore.error?.message });
  await cleanup();
  try { await verifyFinalState(); } catch (e) { rec('final verification aborted', false, String(e.message || e)); }
  const summary = { run, ref: STAGING_REF, pass: results.filter((r) => r.pass).length, fail: results.filter((r) => !r.pass).length };
  console.log(JSON.stringify(summary));
  process.exitCode = summary.fail ? 1 : 0;
}
