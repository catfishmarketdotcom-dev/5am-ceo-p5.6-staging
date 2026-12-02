import { test, expect, beforeAll, afterAll } from "bun:test";
import postgres from "postgres";
import { readFile } from "node:fs/promises";
import { handleCanonicalInbound } from "./inbound.server";
import { sendSigned } from "./transport.server";
import { sha256Hex, verifyDelivery } from "../automation-signing";
const root = postgres({ host: "127.0.0.1", port: 55456, username: "p56lab", database: "postgres", ssl: !1, max: 2 }), name = `p56_check_${Date.now()}`;
let db;
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", BA = "33333333-3333-4333-8333-333333333333", BA2 = "44444444-4444-4444-8444-444444444444", BB = "55555555-5555-4555-8555-555555555555", owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", outsider = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", viewer = "cccccccc-cccc-4ccc-8ccc-cccccccccccc", noMembership = "dddddddd-dddd-4ddd-8ddd-dddddddddddd", platformAdmin = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
let workflow, workflowB, http;
const token = "5amc_svc_local-laboratory-token-only-00001";
let tokenHash;
async function tx(role, uid, run) {
  return await db.begin(async (sql) => {
    await sql.unsafe(`SET LOCAL ROLE ${role}`);
    await sql`SELECT set_config('request.jwt.claim.role',${role},true),set_config('request.jwt.claim.sub',${uid},true)`;
    return await run(sql);
  });
}
const svc = (run) => tx("service_role", "", run), auth = (uid, run) => tx("authenticated", uid, run);
async function claim(generation = "canonical", limit = 1) {
  return svc((sql) => sql`SELECT * FROM public.p56_claim(${generation},${limit})`);
}
async function finish(d, ok) {
  return (await svc((sql) => sql`SELECT public.p56_finish(${String(d.id)}::uuid,${String(d.lease_token)}::uuid,${ok},${ok ? 200 : 503},${ok ? null : "receiver_rejected"},NULL,'lab-key') AS state`))[0]?.state;
}
async function fixture(business = BA, org = A, wf = workflow, status = "queued", held = !1) {
  const event = (await db`INSERT INTO automation_events(event_type,organization_id,business_id,source,idempotency_key,routed_at)
    VALUES('task.created',${org},${business},'api',${crypto.randomUUID()},now()) RETURNING id`)[0]?.id;
  if (!event)
    throw Error("event fixture missing");
  const row = (await db`INSERT INTO automation_deliveries(event_id,workflow_id,organization_id,business_id,provider,status,held)
    VALUES(${event},${wf},${org},${business},'n8n',${status},${held}) RETURNING *`)[0];
  if (!row)
    throw Error("delivery fixture missing");
  return row;
}
async function recover(id, action, evidence = null, user = owner, org = A, business = BA, note = "Verified laboratory disposition") {
  return (await auth(user, (sql) => sql`SELECT p56_recover(${id}::uuid,${org}::uuid,${business}::uuid,${action},${note},${evidence}) AS state`))[0]?.state;
}
const port = { async rpc(functionName, args = {}) {
  if (functionName !== "p56_inbound")
    return { data: null, error: "unknown function" };
  try {
    return { data: (await svc((sql) => sql`SELECT p56_inbound(${String(args.p_hash)},${String(args.p_action)},${String(args.p_key)},${String(args.p_fingerprint)},${sql.json(args.p_body)}) AS result`))[0]?.result, error: null };
  } catch {
    return { data: null, error: "transaction_failed" };
  }
} };
beforeAll(async () => {
  await root.unsafe(`CREATE DATABASE ${name}`);
  db = postgres({ host: "127.0.0.1", port: 55456, username: "p56lab", database: name, ssl: !1, max: 50 });
  for (const path of ["src/lib/automation/test-fixtures/bootstrap.sql", "docs/migration-baseline/drizzle-migrations/0013_p5_central_n8n_automation.sql", "docs/migration-baseline/drizzle-migrations/0014_p56_canonical_automation_tables.sql", "docs/automation/p56-runtime.sql", "docs/automation/p56-legacy-fence.sql"])
    await db.unsafe(await readFile(path, "utf8"));
  await db`INSERT INTO organizations(id) VALUES(${A}),(${B})`;
  await db`INSERT INTO org_businesses(id,organization_id) VALUES(${BA},${A}),(${BA2},${A}),(${BB},${B})`;
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${A},${owner},'owner'),(${B},${outsider},'owner'),(${A},${viewer},'viewer')`;
  await db`INSERT INTO user_roles(user_id,role) VALUES(${platformAdmin},'admin')`;
  const rows = await db`INSERT INTO automation_workflows(owner_kind,organization_id,business_id,workflow_key,name,trigger_event,enabled)
    VALUES('organisation',${A},${BA},'lab-sender','Lab sender','task.created',true),
      ('organisation',${B},${BB},'lab-sender-b','Lab sender B','task.created',true) RETURNING id`;
  workflow = String(rows[0]?.id);
  workflowB = String(rows[1]?.id);
  tokenHash = await sha256Hex(token);
  await db`INSERT INTO n8n_service_credentials(name,organization_id,business_id,scopes,token_hash,token_prefix,expires_at,created_by)
    VALUES('Local-only credential',${A},${BA},ARRAY['tasks:write','opportunities:write','workflow_results:write'],${tokenHash},'local-only',now()+interval '1 day',${owner})`;
  await db`UPDATE automation_control SET dispatch_mode='canonical'`;
}, 30000);
afterAll(async () => {
  http?.stop(!0);
  await db?.end();
  await root.unsafe(`DROP DATABASE IF EXISTS ${name}`);
  await root.end();
});
test("40 concurrent sender connections claim each of 40 events exactly once", async () => {
  const fixtures = await Promise.all(Array.from({ length: 40 }, () => fixture())), claims = await Promise.all(Array.from({ length: 40 }, () => claim())), ids = claims.flat().map((d) => d.id);
  expect(ids.length).toBe(40);
  expect(new Set(ids).size).toBe(40);
  expect(new Set(ids)).toEqual(new Set(fixtures.map((d) => d.id)));
  await Promise.all(claims.flat().map((d) => finish(d, !0)));
}, 20000);
test("legacy and canonical compete for the SAME mapped event; only the selected generation sends", async () => {
  const d = await fixture();
  await db`INSERT INTO n8n_workflows(workflow_key,workflow_name,event_type,enabled) VALUES('lab-legacy','Lab legacy','task.created',true)`;
  await db`INSERT INTO n8n_events(id,event_type,organization_id,business_id,record_type,record_id,idempotency_key) VALUES(${d.event_id},'task.created',${A},${BA},'test',${d.event_id},'lab-legacy-event')`;
  await db`INSERT INTO n8n_workflow_executions(id,organization_id,business_id,workflow_key,event_id) VALUES(${d.id},${A},${BA},'lab-legacy',${d.event_id})`;
  for (const mode of ["cutover", "canonical", "legacy"]) {
    await db`UPDATE automation_control SET dispatch_mode=${mode}`;
    const pairs = await Promise.all(Array.from({ length: 20 }, async () => Promise.all([
      svc((sql) => sql`SELECT id FROM p5_claim_deliveries(1)`),
      claim()
    ]))), legacy = pairs.flatMap((p) => p[0]), canonical = pairs.flatMap((p) => p[1]);
    // After canonical completion, rollback must suppress the unchanged legacy queued copy.
    expect(legacy.length).toBe(0);
    expect(canonical.length).toBe(mode === "canonical" ? 1 : 0);
    for (const row of canonical) await finish(row,true);
    for (const row of legacy) await svc(sql=>sql`SELECT p5_finish_delivery(${row.id}::uuid,true)`);
  }
  await db`UPDATE automation_control SET dispatch_mode='canonical'`;
  await db`UPDATE automation_deliveries SET held=true WHERE id=${d.id}`;
});
test("mode change waits for an active claiming transaction; cannot switch mid-claim", async () => {
  let acquired;
  const ready = new Promise((resolve) => {
    acquired = resolve;
  });
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  }), read = svc(async (sql) => {
    await sql`SELECT dispatch_mode FROM automation_control FOR SHARE`;
    acquired?.();
    await gate;
  });
  await ready;
  let completed = !1;
  const update = db`UPDATE automation_control SET dispatch_mode='cutover'`.then(() => {
    completed = !0;
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(completed).toBe(false);
  } finally { release?.(); }
  await Promise.all([read, update]);
  expect(completed).toBe(!0);
  await db`UPDATE automation_control SET dispatch_mode='canonical'`;
});
test("lease is precisely 600 seconds and a receipt before expiry succeeds", async () => {
  await fixture();
  const d = (await claim())[0];
  if (!d)
    throw Error("missing claim");
  const r = await db`SELECT extract(epoch FROM locked_until-started_at)::int AS seconds FROM automation_deliveries WHERE id=${d.id}`;
  expect(r[0]?.seconds).toBe(600);
  await db`UPDATE automation_deliveries SET locked_until=now()+interval '1 second' WHERE id=${d.id}`;
  expect(await finish(d, !0)).toBe("delivered");
});
test("expired in-flight request is held; late successful completion and retries cannot release it", async () => {
  await fixture();
  const d = (await claim())[0];
  if (!d)
    throw Error("missing claim");
  await db`UPDATE automation_deliveries SET locked_until=now()-interval '1 second' WHERE id=${d.id}`;
  const expired = await svc((sql) => sql`SELECT p56_expire() AS count`);
  expect(Number(expired[0]?.count)).toBeGreaterThanOrEqual(1);
  expect(await finish(d, !0)).toBe("outcome_unknown");
  expect((await claim()).length).toBe(0);
  const row = (await db`SELECT held,hold_reason,status FROM automation_deliveries WHERE id=${d.id}`)[0];
  expect(row).toMatchObject({ held: !0, hold_reason: "outcome_unknown", status: "delivering" });
  await expect(recover(String(d.id), "replay")).rejects.toThrow();
  expect(await recover(String(d.id), "confirm", "Receiver confirmed original acceptance")).toBe("resolved");
});
test("lease token rejects a superseded sender completion", async () => {
  await fixture();
  const d = (await claim())[0];
  if (!d)
    throw Error("missing claim");
  const old = { ...d, lease_token: crypto.randomUUID() };
  expect(await finish(old, !0)).toBe("stale");
  expect(await finish(d, !0)).toBe("delivered");
});
test("four held historical-style rows preserve statuses and errors even if their workflow is enabled", async () => {
  const rows = await Promise.all(["failed", "failed", "queued", "queued"].map((s) => fixture(BA, A, workflow, s, !0)));
  await db`UPDATE automation_deliveries SET last_error='historical failure',attempt_count=1 WHERE id IN ${db(rows.map((r) => r.id))} AND status='failed'`;
  expect((await claim("canonical", 100)).length).toBe(0);
  const stored = await db`SELECT status,attempt_count,last_error FROM automation_deliveries WHERE id IN ${db(rows.map((r) => r.id))} ORDER BY status`;
  expect(stored.filter((r) => r.status === "failed").map((r) => r.last_error)).toEqual(["historical failure", "historical failure"]);
  expect(stored.filter((r) => r.status === "queued").length).toBe(2);
});
test("8 failed attempts dead-letter; concurrent replay appends attempt 9 without resetting history", async () => {
  const f = await fixture();
  let latest;
  for (let i = 1;i <= 8; i++) {
    await db`UPDATE automation_deliveries SET next_attempt_at=now() WHERE id=${f.id}`;
    latest = (await claim())[0];
    if (!latest)
      throw Error("missing attempt");
    expect(await finish(latest, !1)).toBe(i === 8 ? "dead" : "failed");
  }
  const replies = await Promise.all(Array.from({ length: 20 }, () => recover(String(f.id), "replay")));
  expect(replies.filter((r) => r === "replay_requested").length).toBe(1);
  const d = (await claim())[0];
  if (!d)
    throw Error("missing replay");
  expect(d.attempt_count).toBe(9);
  expect(await finish(d, !0)).toBe("delivered");
  const history = await db`SELECT attempt_number FROM automation_delivery_attempts WHERE delivery_id=${f.id} ORDER BY attempt_number`;
  expect(history.map((r) => r.attempt_number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(Number((await db`SELECT count(*) FROM automation_alerts WHERE delivery_id=${f.id} AND kind='delivery_dead'`)[0]?.count)).toBe(1);
});
test("organisation A owner cannot recover organisation B deliveries", async () => {
  const d = await fixture(BB, B, workflowB, "failed");
  await expect(recover(String(d.id), "dismiss", null, owner, B, BB)).rejects.toThrow();
});
test("organisation B owner cannot recover organisation A deliveries", async () => {
  const d = await fixture(BA, A, workflow, "failed");
  await expect(recover(String(d.id), "dismiss", null, outsider, A, BA)).rejects.toThrow();
});
test("authenticated outsider with no membership cannot recover", async () => {
  const d = await fixture(BA, A, workflow, "failed");
  await expect(recover(String(d.id), "dismiss", null, noMembership, A, BA)).rejects.toThrow();
});
test("viewer cannot recover", async () => {
  const d = await fixture(BA, A, workflow, "failed");
  await expect(recover(String(d.id), "replay", null, viewer)).rejects.toThrow();
});
test("wrong-business recovery is rejected", async () => {
  const d = await fixture(BA, A, workflow, "failed");
  await expect(recover(String(d.id), "replay", null, owner, A, BA2)).rejects.toThrow();
});
test("authorised platform admin can recover", async () => {
  const d = await fixture(BA, A, workflow, "failed");
  expect(await recover(String(d.id), "dismiss", null, platformAdmin)).toBe("resolved");
});
test("signed-out recovery is rejected", async () => {
  const d = await fixture(BA, A, workflow, "failed");
  await expect(tx("anon", "", (sql) => sql`SELECT p56_recover(${String(d.id)}::uuid,${A}::uuid,${BA}::uuid,'dismiss','Signed-out attempt',NULL)`)).rejects.toThrow();
});
test("business workflow cannot receive another business event; platform workflow requires exact opt-in", async () => {
  await expect(fixture(BA2)).rejects.toThrow(/scope mismatch/);
  const w = (await db`INSERT INTO automation_workflows(owner_kind,workflow_key,name,trigger_event,enabled) VALUES('platform','lab-platform','Managed','task.created',true) RETURNING id`)[0];
  if (!w)
    throw Error("missing platform workflow");
  await expect(fixture(BA, A, String(w.id))).rejects.toThrow(/scope mismatch/);
  await db`INSERT INTO automation_workflow_opt_ins(workflow_id,organization_id,business_id) VALUES(${w.id},${A},${BA})`;
  const d = await fixture(BA, A, String(w.id));
  await expect(fixture(BA2, A, String(w.id))).rejects.toThrow();
  await db`UPDATE automation_deliveries SET held=true WHERE id=${d.id}`;
  const visible = await auth(owner, (sql) => sql`SELECT id,provider_config FROM automation_workflows WHERE owner_kind='platform'`);
  expect(visible.length).toBe(0);
});
test("inbound HTTP: 40 concurrent identical requests create one task and return one resource ID", async () => {
  http = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (req) => handleCanonicalInbound(port, req, "tasks.create") });
  const responses = await Promise.all(Array.from({ length: 40 }, () => fetch(`http://127.0.0.1:${http?.port}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": "lab-identical-requests", "Content-Type": "application/json" }, body: JSON.stringify({ business_id: BA, title: "Concurrent inbound task" }) })));
  expect(responses.map((r) => r.status)).toEqual(Array(40).fill(201));
  const payloads = await Promise.all(responses.map((r) => r.json()));
  expect(new Set(payloads.map((p) => p.id)).size).toBe(1);
  expect(Number((await db`SELECT count(*) FROM org_tasks WHERE title='Concurrent inbound task'`)[0]?.count)).toBe(1);
  const conflict = await fetch(`http://127.0.0.1:${http.port}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": "lab-identical-requests" }, body: JSON.stringify({ business_id: BA, title: "Changed request body" }) });
  expect(conflict.status).toBe(409);
  const wrong = await fetch(`http://127.0.0.1:${http.port}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": "lab-foreign-business" }, body: JSON.stringify({ business_id: BB, title: "Forbidden task" }) });
  expect(wrong.status).toBe(403);
}, 20000);
test("transaction failure leaves neither task nor poisoned processing key", async () => {
  const body = { business_id: BA, title: "Invalid priority task", priority: 99 }, result = await port.rpc("p56_inbound", { p_hash: tokenHash, p_action: "tasks.create", p_key: "lab-rollback-key", p_fingerprint: await sha256Hex(JSON.stringify(body)), p_body: body });
  expect(result.error).not.toBeNull();
  expect(Number((await db`SELECT count(*) FROM org_tasks WHERE title='Invalid priority task'`)[0]?.count)).toBe(0);
  expect(Number((await db`SELECT count(*) FROM automation_idempotency_keys WHERE idem_key='lab-rollback-key'`)[0]?.count)).toBe(0);
});
test("30-day duplicate guarantee is stored exactly; canonical hold rejects side effects", async () => {
  const row = (await db`SELECT extract(epoch FROM expires_at-created_at)::int AS seconds FROM automation_idempotency_keys LIMIT 1`)[0];
  expect(row?.seconds).toBe(2592000);
  await svc(sql=>sql`SELECT p56_expire()`);
  await db`UPDATE automation_deliveries SET held=true WHERE status='delivering'`;
  await db`UPDATE automation_control SET dispatch_mode='legacy'`;
  const r = await port.rpc("p56_inbound", { p_hash: tokenHash, p_action: "tasks.create", p_key: "lab-held-inbound", p_fingerprint: "a".repeat(64), p_body: { business_id: BA, title: "Held inbound task" } });
  expect(r.data).toMatchObject({ status: 503 });
  expect(Number((await db`SELECT count(*) FROM org_tasks WHERE title='Held inbound task'`)[0]?.count)).toBe(0);
  await db`UPDATE automation_control SET dispatch_mode='canonical'`;
});
test("real HTTP sender signs raw body and receiver validates it", async () => {
  let accepted = 0, bodySeen = "";
  const receiver = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    bodySeen = await req.text();
    const verified = await verifyDelivery({ body: bodySeen, headers: Object.fromEntries(req.headers), keys: { lab: "local-only-signing-secret-32-chars" } });
    if (verified.ok)
      accepted++;
    return new Response("", { status: verified.ok ? 200 : 401 });
  } });
  try {
    const r = await sendSigned({ url: `http://127.0.0.1:${receiver.port}`, body: { z: 2, a: 1 }, eventId: A, deliveryId: BA, signing: { keyId: "lab", secret: "local-only-signing-secret-32-chars" } });
    expect(r.ok).toBe(!0);
    expect(accepted).toBe(1);
    expect(bodySeen).toBe('{"a":1,"z":2}');
  } finally {
    receiver.stop(!0);
  }
});
test("cleanup removes eligible 91-day terminal event but keeps held, pending, active-run and audited records", async () => {
  const terminal = await fixture(), held = await fixture(BA, A, workflow, "failed", !0), pending = await fixture(), running = await fixture(), audited = await fixture(BA, A, workflow, "cancelled"), ids = [terminal, held, pending, running, audited].map((r) => r.event_id);
  await db`UPDATE automation_events SET created_at=now()-interval '91 days' WHERE id IN ${db(ids)}`;
  await db`UPDATE automation_deliveries SET status='delivered',completed_at=now()-interval '91 days' WHERE id IN ${db([terminal.id, running.id])}`;
  await db`INSERT INTO automation_workflow_runs(workflow_id,workflow_version,event_id,organization_id,business_id) VALUES(${workflow},1,${running.event_id},${A},${BA})`;
  await db`INSERT INTO automation_recovery_audit(delivery_id,organization_id,action,note) VALUES(${audited.id},${A},'dismissed','Keep audit provenance')`;
  await svc((sql) => sql`SELECT p56_cleanup()`);
  const survivors = await db`SELECT id FROM automation_events WHERE id IN ${db(ids)}`;
  expect(survivors.map((r) => r.id)).not.toContain(terminal.event_id);
  expect(survivors.length).toBe(4);
  expect(Number((await db`SELECT count(*) FROM automation_cleanup_log`)[0]?.count)).toBe(1);
  await expect(auth(viewer, (sql) => sql`SELECT p56_cleanup()`)).rejects.toThrow();
});

test('same inbound key in two organisations returns independent resources',async()=> {
  const hashB=await sha256Hex('5amc_svc_local-laboratory-org-B-only-token');
  await db`INSERT INTO n8n_service_credentials(name,organization_id,business_id,scopes,token_hash,token_prefix,expires_at,created_by)
  VALUES('Lab B',${B},${BB},ARRAY['tasks:write'],${hashB},'lab-B',now()+interval '1 day',${outsider})`;
  const call=(hash,business)=>port.rpc('p56_inbound',{p_hash:hash,p_action:'tasks.create',p_key:'shared-key-across-organisations',p_fingerprint:'b'.repeat(64),p_body:{business_id:business,title:'Independent organisation task'}});
  const [a,b]=await Promise.all([call(tokenHash,BA),call(hashB,BB)]);
  expect(a.data.status).toBe(201);expect(b.data.status).toBe(201);expect(a.data.body.id).not.toBe(b.data.body.id);
});

test('40 racing dispatchers produce exactly one HTTP request for one event',async()=> {
  // Hold previous fixtures so this test has one eligible record.
  await db`UPDATE automation_deliveries SET held=true WHERE status IN ('queued','failed')`;
  const f=await fixture();let received=0;
  const receiver=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){received++;expect(req.headers.get('idempotency-key')).toBe(String(f.id));return new Response('',{status:200});}});
  try {
    await Promise.all(Array.from({length:40},async()=> {
      const d=(await claim())[0];if(!d)return;
      const r=await sendSigned({url:`http://127.0.0.1:${receiver.port}`,body:{event_id:d.event_id},eventId:d.event_id,deliveryId:d.id,signing:{keyId:'lab',secret:'local-only-signing-secret-32-chars'}});
      expect(r.ok).toBe(true);await finish(d,true);
    }));
    expect(received).toBe(1);
  } finally {receiver.stop(true);}
});

test('outbound redirects are rejected without contacting the redirect destination',async()=> {
  let destinationCalls=0;
  const target=Bun.serve({hostname:'127.0.0.1',port:0,fetch(){destinationCalls++;return new Response('');}});
  const redirect=Bun.serve({hostname:'127.0.0.1',port:0,fetch(){return new Response('',{status:302,headers:{Location:`http://127.0.0.1:${target.port}`}});}});
  try {
    const r=await sendSigned({url:`http://127.0.0.1:${redirect.port}`,body:{},eventId:A,deliveryId:BA,signing:{keyId:'lab',secret:'local-only-signing-secret-32-chars'}});
    expect(r.status).toBe(302);expect(r.ok).toBe(false);expect(destinationCalls).toBe(0);
  } finally {redirect.stop(true);target.stop(true);}
});

test('native deterministic event-condition-action records one run and task without n8n',async()=> {
  const w=(await db`INSERT INTO automation_workflows(owner_kind,organization_id,business_id,workflow_key,name,trigger_event,provider,enabled,created_by,conditions,actions)
    VALUES('organisation',${A},${BA},'lab-native','Native lab','task.created','native',true,${owner},
      '[{"type":"event_type","value":"task.created"}]','[{"type":"create_task","title":"Native deterministic task"}]') RETURNING id`)[0];
  const f=await fixture(BA,A,w.id);await db`UPDATE automation_deliveries SET provider='native' WHERE id=${f.id}`;
  const claimed=await svc(sql=>sql`SELECT * FROM p56_claim('canonical',1,'native')`);const d=claimed[0];expect(d.id).toBe(f.id);
  const result=await svc(sql=>sql`SELECT p56_native(${d.id}::uuid,${d.lease_token}::uuid) AS result`);
  expect(result[0].result.status).toBe('succeeded');
  const duplicate=await svc(sql=>sql`SELECT p56_native(${d.id}::uuid,${d.lease_token}::uuid) AS result`);
  expect(duplicate[0].result.status).toBe('stale');
  expect(Number((await db`SELECT count(*) FROM org_tasks WHERE title='Native deterministic task'`)[0].count)).toBe(1);
  const steps=await db`SELECT step_kind,outcome FROM automation_workflow_run_steps WHERE run_id=${result[0].result.run_id} ORDER BY step_kind`;
  expect(steps).toEqual([{step_kind:'action',outcome:'succeeded'},{step_kind:'condition',outcome:'passed'}]);
});

test('nonmatching native condition records a skipped run without creating a task',async()=> {
  const w=(await db`INSERT INTO automation_workflows(owner_kind,organization_id,business_id,workflow_key,name,trigger_event,provider,enabled,created_by,conditions,actions)
    VALUES('organisation',${A},${BA},'lab-native-skip','Native skip','task.created','native',true,${owner},
      '[{"type":"payload_equals","field":"priority","value":5}]','[{"type":"create_task","title":"Should never be created"}]') RETURNING id`)[0];
  const f=await fixture(BA,A,w.id);await db`UPDATE automation_deliveries SET provider='native' WHERE id=${f.id}`;
  const d=(await svc(sql=>sql`SELECT * FROM p56_claim('canonical',1,'native')`))[0];
  const result=await svc(sql=>sql`SELECT p56_native(${d.id}::uuid,${d.lease_token}::uuid) AS result`);
  expect(result[0].result.status).toBe('skipped');
  expect(Number((await db`SELECT count(*) FROM org_tasks WHERE title='Should never be created'`)[0].count)).toBe(0);
});

test('activation is refused while another generation has unclassified in-flight work',async()=> {
  await db`UPDATE automation_control SET dispatch_mode='cutover'`;
  const f=await fixture();await db`UPDATE automation_deliveries SET status='delivering',locked_until=now()+interval '10 minutes' WHERE id=${f.id}`;
  await expect(db`UPDATE automation_control SET dispatch_mode='canonical'`).rejects.toThrow(/in-flight/);
  await db`UPDATE automation_deliveries SET held=true WHERE id=${f.id}`;
  await db`UPDATE automation_control SET dispatch_mode='canonical'`;
});

test('an untouched legacy event is claimable only while legacy is elected',async()=> {
  // Earlier native task fixtures intentionally exercised the unchanged P5 capture trigger.
  // Isolate this scenario from those incidental laboratory queue rows.
  await db`UPDATE n8n_workflow_executions SET status='cancelled' WHERE status IN ('queued','failed')`;
  const id=crypto.randomUUID();
  await db`INSERT INTO n8n_events(id,event_type,organization_id,business_id,record_type,record_id,idempotency_key)
    VALUES(${id},'task.created',${A},${BA},'test',${id},${id})`;
  await db`INSERT INTO n8n_workflow_executions(id,organization_id,business_id,workflow_key,event_id) VALUES(${id},${A},${BA},'lab-legacy',${id})`;
  expect((await svc(sql=>sql`SELECT id FROM p5_claim_deliveries(100)`)).length).toBe(0);
  await db`UPDATE automation_control SET dispatch_mode='legacy'`;
  const rows=await svc(sql=>sql`SELECT id FROM p5_claim_deliveries(100)`);expect(rows.map(r=>r.id)).toEqual([id]);
  await svc(sql=>sql`SELECT p5_finish_delivery(${id}::uuid,true)`);
  await db`UPDATE automation_control SET dispatch_mode='canonical'`;
});
test('delivered event retention default remains 90 days',async()=> {
  expect((await db`SELECT retain_days FROM automation_retention_policy WHERE record_kind='delivered_events'`)[0].retain_days).toBe(90);
});
test('idempotency retention default remains 30 days',async()=> {
  expect((await db`SELECT retain_days FROM automation_retention_policy WHERE record_kind='idempotency_keys'`)[0].retain_days).toBe(30);
});
test('agent execution retention default remains 180 days',async()=> {
  expect((await db`SELECT retain_days FROM automation_retention_policy WHERE record_kind='agent_executions'`)[0].retain_days).toBe(180);
});

test('cleanup skips a terminal record locked by concurrent recovery',async()=> {
  const f=await fixture();
  await db`UPDATE automation_events SET created_at=now()-interval '91 days' WHERE id=${f.event_id}`;
  await db`UPDATE automation_deliveries SET status='delivered',completed_at=now()-interval '91 days' WHERE id=${f.id}`;
  let ready;const acquired=new Promise(resolve=>{ready=resolve;});let release;const gate=new Promise(resolve=>{release=resolve;});
  const recovery=svc(async sql=>{await sql`SELECT id FROM automation_deliveries WHERE id=${f.id} FOR UPDATE`;ready();await gate;});
  await acquired;
  try {
    await svc(sql=>sql`SELECT p56_cleanup()`);
    expect(Number((await db`SELECT count(*) FROM automation_events WHERE id=${f.event_id}`)[0].count)).toBe(1);
  } finally {release();await recovery;}
});
