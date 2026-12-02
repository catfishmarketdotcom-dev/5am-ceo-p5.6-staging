// Manual-only staging rollback regression. Never imported by the app. Run:
// P56_STAGING_OPT_IN=ycfgrzuiyebmnwksnekl bun scripts/p56-staging/rollback.js
// Uses tasks.update with an invalid status (violates org_tasks tasks_supported_status).
import { createClient } from '@supabase/supabase-js';
import { assertTarget, networkGuard, STAGING_REF, STAGING_MARKER_USER } from './safety.js';
import { sha256Hex } from '../../src/lib/automation-signing';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
assertTarget(url, process.env.P56_STAGING_OPT_IN);
if (process.env.VITE_SUPABASE_PROJECT_ID !== STAGING_REF) throw new Error('staging_target_refused');
if (!key) throw new Error('staging_credentials_missing');
globalThis.fetch = networkGuard(url, globalThis.fetch.bind(globalThis), new Set());
const svc = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const run = `p56r${Date.now().toString(36)}`;
const results = [];
const ids = { users: [], orgs: [] };
const rec = (name, pass, detail) => { results.push({ name, pass }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`); };
const must = (r) => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.data; };
const cnt = async (table, col, val) => { let q = svc.from(table).select('*', { count: 'exact', head: true }); if (col) q = q.eq(col, val); const r = await q; if (r.error) throw new Error(table + ' ' + r.error.message); return r.count ?? 0; };
const TABLES = ['org_tasks', 'automation_idempotency_keys', 'automation_events', 'automation_deliveries', 'automation_delivery_attempts', 'n8n_events', 'n8n_workflow_executions', 'org_opportunities'];
const snapshot = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await cnt(t)])));

async function main() {
  const marker = await svc.auth.admin.getUserById(STAGING_MARKER_USER);
  rec('staging marker account present (backend identity check)', !!marker.data?.user, { ref: STAGING_REF, host: new URL(url).host });
  const mode0 = must(await svc.from('automation_control').select('dispatch_mode').single());
  rec('dispatch mode legacy before test', mode0.dispatch_mode === 'legacy', mode0);
  if (mode0.dispatch_mode !== 'legacy') throw new Error('unexpected_start_mode');
  const schedules = await svc.from('n8n_workflows').select('*', { count: 'exact', head: true });
  rec('no n8n workflows or credentials present before fixtures', (schedules.count ?? 0) === 0 && (await cnt('n8n_service_credentials')) === 0);

  const email = `${run}-owner@p56-staging.invalid`;
  const owner = must(await svc.auth.admin.createUser({ email, password: crypto.randomUUID() + 'Aa1!', email_confirm: true, user_metadata: { full_name: 'P56 Synthetic rollback owner' } })).user;
  ids.users.push(owner.id);
  const org = must(await svc.from('organizations').insert({ name: 'P56 Synthetic rollback', slug: `${run}-org` }).select('id').single()).id;
  ids.orgs.push(org);
  must(await svc.from('organization_memberships').insert({ organization_id: org, user_id: owner.id, role: 'owner', status: 'active' }));
  const biz = must(await svc.from('org_businesses').insert({ organization_id: org, user_id: owner.id, name: 'P56 Synthetic rollback biz' }).select('id').single()).id;
  const token = `p56-synthetic-${crypto.randomUUID()}-${crypto.randomUUID()}`;
  const hash = await sha256Hex(token);
  const cred = must(await svc.from('n8n_service_credentials').insert({ name: `P56 synthetic ${run}`, organization_id: org, business_id: biz, scopes: ['tasks:write'], token_hash: hash, token_prefix: run, expires_at: new Date(Date.now() + 3600000).toISOString(), created_by: owner.id }).select('id').single());

  const switched = must(await svc.from('automation_control').update({ dispatch_mode: 'canonical', updated_reason: `${run} approved rollback regression only` }).eq('id', true).select('dispatch_mode').single());
  rec('staging temporarily switched to candidate dispatch', switched.dispatch_mode === 'canonical', switched);

  const inbound = async (action, k, body) => svc.rpc('p56_inbound', { p_hash: hash, p_action: action, p_key: k, p_fingerprint: await sha256Hex(JSON.stringify(body)), p_body: body });
  const seedBody = { business_id: biz, title: `${run} seed task`, priority: 3 };
  const seed = must(await inbound('tasks.create', `${run}-seed`, seedBody));
  const taskId = seed.body.id;
  rec('seed task created through inbound (201)', seed.status === 201 && !!taskId, seed);
  const taskBefore = must(await svc.from('org_tasks').select('*').eq('id', taskId).single());
  const before = await snapshot();
  console.log('SNAPSHOT_BEFORE', JSON.stringify(before));

  const badKey = `${run}-badstatus`;
  const badBody = { business_id: biz, task_id: taskId, title: `${run} PARTIAL`, priority: 5, status: 'not_a_status' };
  const bad = await inbound('tasks.update', badKey, badBody);
  const taskAfter = must(await svc.from('org_tasks').select('*').eq('id', taskId).single());
  const afterBad = await snapshot();
  const badKeys = await cnt('automation_idempotency_keys', 'idem_key', badKey);
  rec('invalid status request fails with the database check violation', !!bad.error && /tasks_supported_status/.test(bad.error.message) && bad.error.code === '23514', { code: bad.error?.code, message: bad.error?.message, data: bad.data });
  rec('no task created and no partial update (title, priority, status, updated_at unchanged)', JSON.stringify(taskAfter) === JSON.stringify(taskBefore), { before: { title: taskBefore.title, priority: taskBefore.priority, status: taskBefore.status, updated_at: taskBefore.updated_at }, after: { title: taskAfter.title, priority: taskAfter.priority, status: taskAfter.status, updated_at: taskAfter.updated_at } });
  rec('no idempotency record committed for the failed key', badKeys === 0, { keys: badKeys });
  rec('table counts unchanged (tasks, keys, events, deliveries, attempts, n8n, opportunities)', JSON.stringify(afterBad) === JSON.stringify(before), { before, after: afterBad });

  const retry = await inbound('tasks.update', badKey, badBody);
  const retryKeys = await cnt('automation_idempotency_keys', 'idem_key', badKey);
  rec('same key + same invalid payload is re-evaluated (fails again, not replayed, no key)', !!retry.error && retry.error.code === '23514' && retryKeys === 0, { code: retry.error?.code, keys: retryKeys });

  const concBad = await Promise.all(Array.from({ length: 20 }, () => inbound('tasks.update', badKey, badBody)));
  const afterConcBad = await snapshot();
  const taskAfterConc = must(await svc.from('org_tasks').select('*').eq('id', taskId).single());
  rec('20 concurrent invalid duplicates all fail with no effects', concBad.every((r) => r.error?.code === '23514') && JSON.stringify(afterConcBad) === JSON.stringify(before) && JSON.stringify(taskAfterConc) === JSON.stringify(taskBefore), { failed: concBad.filter((r) => r.error?.code === '23514').length, after: afterConcBad });

  const goodBody = { ...badBody, title: `${run} corrected`, status: 'in_progress' };
  const concGood = await Promise.all(Array.from({ length: 20 }, () => inbound('tasks.update', badKey, goodBody)));
  const goodKeys = must(await svc.from('automation_idempotency_keys').select('status,response_status,resource_id').eq('idem_key', badKey));
  const taskGood = must(await svc.from('org_tasks').select('title,status,priority').eq('id', taskId).single());
  const afterGood = await snapshot();
  const okAll = concGood.every((r) => !r.error && r.data.status === 200 && r.data.body.id === taskId);
  rec('same key with corrected payload succeeds; 20 concurrent duplicates apply once and replay', okAll && concGood.filter((r) => r.data?.replayed === false).length === 1 && goodKeys.length === 1 && goodKeys[0].status === 'completed' && goodKeys[0].resource_id === taskId && taskGood.status === 'in_progress' && taskGood.title === goodBody.title && afterGood.org_tasks === before.org_tasks && afterGood.automation_idempotency_keys === before.automation_idempotency_keys + 1, { initial: concGood.filter((r) => r.data?.replayed === false).length, errors: concGood.filter((r) => r.error).map((r) => r.error.message).slice(0, 3), keys: goodKeys, task: taskGood, before, after: afterGood });

  const conflict = must(await inbound('tasks.update', badKey, badBody));
  rec('after success, the original invalid payload under the same key returns 409 conflict', conflict.status === 409 && conflict.body.error === 'idempotency_conflict', conflict);

  const restored = must(await svc.from('automation_control').update({ dispatch_mode: 'legacy', updated_reason: `${run} rollback regression complete; legacy restored` }).eq('id', true).select('dispatch_mode').single());
  rec('legacy restored immediately after test', restored.dispatch_mode === 'legacy', restored);
  void cred;
}

async function cleanup() {
  const o = ids.orgs;
  if (o.length) for (const t of ['automation_idempotency_keys', 'automation_delivery_attempts', 'automation_deliveries', 'automation_workflow_runs', 'automation_events', 'n8n_workflow_executions', 'n8n_events', 'org_tasks', 'n8n_service_credentials', 'org_businesses', 'organization_memberships']) {
    const col = t === 'automation_delivery_attempts' ? null : 'organization_id';
    if (!col) continue;
    const r = await svc.from(t).delete().in(col, o); if (r.error) console.log('CLEANUP_NOTE', t, r.error.message);
  }
  if (o.length) { const r = await svc.from('organizations').delete().in('id', o); if (r.error) console.log('CLEANUP_NOTE organizations', r.error.message); }
  for (const id of ids.users) { const r = await svc.auth.admin.deleteUser(id); if (r.error) console.log('CLEANUP_NOTE user', r.error.message); }
}

try { await main(); } catch (e) { rec('rollback regression aborted', false, String(e.message || e)); }
finally {
  const restore = await svc.from('automation_control').update({ dispatch_mode: 'legacy', updated_reason: `${run} finally-block legacy restoration` }).eq('id', true).select('dispatch_mode').single();
  rec('finally-block legacy restoration', restore.data?.dispatch_mode === 'legacy' && !restore.error, { error: restore.error?.message });
  await cleanup();
  const ctl = (await svc.from('automation_control').select('dispatch_mode,updated_reason,updated_at').single()).data;
  rec('independent re-read: dispatch mode legacy', ctl?.dispatch_mode === 'legacy', ctl);
  const tables = ['organizations', 'org_businesses', 'org_tasks', 'organization_memberships', 'automation_idempotency_keys', 'automation_events', 'automation_deliveries', 'automation_delivery_attempts', 'n8n_service_credentials', 'n8n_events', 'n8n_workflow_executions', 'n8n_workflows'];
  const counts = Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await cnt(t)])));
  rec('all synthetic records removed', Object.values(counts).every((n) => n === 0), counts);
  const users = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const m = (await svc.auth.admin.getUserById(STAGING_MARKER_USER)).data?.user;
  rec('original unconfirmed staging account preserved; only account left', users.data?.users?.length === 1 && m?.id === STAGING_MARKER_USER && !m.email_confirmed_at, { authUsers: users.data?.users?.length });
  const s = { run, ref: STAGING_REF, pass: results.filter((r) => r.pass).length, fail: results.filter((r) => !r.pass).length };
  console.log(JSON.stringify(s));
  process.exitCode = s.fail ? 1 : 0;
}
