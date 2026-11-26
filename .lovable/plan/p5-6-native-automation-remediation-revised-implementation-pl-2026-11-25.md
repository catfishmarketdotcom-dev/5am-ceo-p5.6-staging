# P5.6 — Native Automation Remediation: Revised Implementation Plan (v2)

Status: plan only. No migrations, data changes, trigger changes, schedule changes or code deploys until approved.

## 1. Verified current state (live, checked 25 Nov 2026)

| Item | Live finding |
|---|---|
| `agent_integration_events` (P4) | 2 rows, `pending`; no consumer; no inbound FKs |
| `n8n_events` (P5) | 5 rows (4 routed, 1 unrouted); unique `idempotency_key` |
| `n8n_workflow_executions` | 4 rows, all for workflow `p5_test_sink` (disabled): 2 `queued` (0 tries), 2 `failed` (1 of 8 tries, error "simulated n8n outage", next try 24 Nov 18:00, no lease held) |
| `n8n_workflows` | 1 row, global, disabled |
| Triggers | `zz_p5_event` on org_briefs, org_tasks, org_opportunities, org_mentions, agent_executions |
| Schedules | `p5-n8n-dispatch` every 5 min (active); briefs every 15 min |
| Routes | `/api/public/jobs/n8n-dispatch`; `/api/v1/{tasks, tasks/*, opportunities, prospects, workflow-results, agent-executions}` |

The 2 failed rows are **not dead**: they are retryable failures from the P5 outage test. They are only idle
because their workflow is disabled.

## 2. Cut-over procedure (point 1)

```text
A. Freeze     pause p5-n8n-dispatch (cron.alter_job active=false); record job id + state
B. Drain      wait until no row has locked_until > now(); abort cut-over if any lease is still active
              after lease timeout + 1 min; never steal a live lease
C. Fence      set automation_control.dispatch_mode = 'cutover' — legacy p5_claim_deliveries and the
              new claim RPC both return nothing unless mode matches their own generation
D. Migrate    one transaction: create canonical tables, backfill with SAME ids, switch triggers to
              canonical emit, mark legacy rows migrated_at/migrated_to (status untouched), revoke
              legacy claim RPC
E. Reconcile  automated SQL report must pass: per-table counts, id-by-id match, status match, retry
              counts, error text, timestamps, event->delivery links, org/business links; zero orphans;
              zero deliveries claimable by both generations
F. Resume     only if E passes: set dispatch_mode='canonical', repoint the managed schedule (via
              structured schedule tool) to the canonical dispatcher, reactivate it
G. Rollback   if E fails: transaction is not committed / mode returns to 'legacy', schedule resumed
              unchanged; report and stop
```

Exactly-once guard: canonical delivery has a unique `(event_id, workflow_id, provider)` constraint and a
`delivery_generation` column; the legacy function is fenced by mode before and revoked after.

## 3. Existing failed deliveries (point 2)

- Copied with original status `failed`, `retry_count=1`, error text and timestamps unchanged.
- Their single historical try is written as attempt #1 in `automation_delivery_attempts`,
  marked `source='legacy_backfill'`, `failure_category='provider_unavailable'`, `retry_decision='retry'`.
- Explicit classification recorded per row in the reconciliation report: **retryable, test-origin,
  workflow disabled -> held**. They will not retry while their workflow is disabled; an admin may replay
  or dismiss them, which appends history and never overwrites it.
- The 2 queued rows are copied as `queued`, also held by the disabled workflow.

## 4. Signed outbound delivery (point 3) — format `v1`

```text
Headers
  X-5AM-Signature-Version: v1
  X-5AM-Event-Id:          <uuid of automation_events.id>
  X-5AM-Delivery-Id:       <uuid>
  X-5AM-Timestamp:         <unix seconds, UTC>
  X-5AM-Key-Id:            <key id, e.g. k2026-11>
  X-5AM-Signature:         v1=<lowercase hex>

body_sha256 = hex(SHA-256(raw request body bytes exactly as sent))
string_to_sign = "v1\n" + timestamp + "\n" + event_id + "\n" + delivery_id + "\n" + body_sha256
signature  = hex(HMAC-SHA256(secret[key_id], UTF-8(string_to_sign)))
```

- Body is serialised once (sorted keys, no whitespace) and the same bytes are sent and hashed.
- Receiver: reject unknown version/key id; reject |now − timestamp| > 300 s; recompute and compare with
  constant-time equality (`crypto.subtle.verify` / `timingSafeEqual`); reject an event id seen within
  the last 24 h (replay cache, longer than the tolerance window).
- Replays and retries reuse the same event id with a new timestamp and signature; receivers dedupe on
  event id.
- Keys: server-side secrets `AUTOMATION_SIGNING_KEYS` (JSON map key_id -> secret) and
  `AUTOMATION_SIGNING_ACTIVE_KEY`. Rotation: add new key -> switch active -> keep old key accepted by our
  own verifier/tests for 7 days -> remove. Each attempt records the key id used. Secrets never in the
  database, browser, logs or API responses.
- Verification guide and a reference verifier ship in docs.

## 5. Native workflow runs (point 4) — included in P5.6

New `automation_workflow_runs` and `automation_workflow_run_steps`. Scope is single-event,
deterministic **event -> conditions -> actions**:
- Conditions from a fixed server registry (field equals/in/greater-than on the event payload, business
  match, event type). No user code.
- Actions from a fixed registry calling existing authorised RPCs: create task, update task status,
  create opportunity, delegate via `p4_delegate_task`, send to provider (n8n).
- Each step records input summary, outcome, error, duration; a run is idempotent per
  `(workflow_id, workflow_version, event_id)`.
- Deferred to P6.5: multi-step branching, delays, approval waits, loops.

## 6. Workflow permissions and business isolation (point 6)

| Workflow owner | Who can see | Who can create / edit / enable | Applies to |
|---|---|---|---|
| Platform | platform admins; orgs see name + "managed by 5AM CEO" only, never config | platform admins only | events of organisations explicitly opted in |
| Organisation-wide | that org's members (viewer+) | org owner/admin | all non-archived businesses in that org |
| Business-scoped | that org's members | org owner/admin, manager for own business | only events whose business_id equals the workflow's |

Enforced three ways: (1) table check constraints (`owner_kind='platform'` ⇔ organization_id IS NULL;
business must belong to the org via composite FK); (2) RLS on every new table using `p2_role` and
`has_role`; (3) the dispatcher re-checks org and business match before every run and every action, and
actions run with the workflow's own org/business scope, never the event's claim. Server functions verify
membership on every call; the UI is never trusted for isolation.

## 7. Inbound idempotency

`automation_idempotency_keys`: unique `(organization_id, credential_id, action, key)`; stores request
SHA-256 fingerprint, status (processing/completed/failed), resource reference and stored response.
Same key + same body -> stored response; same key + different body -> 409; concurrent -> second waits
on the unique row and returns the first result. **Guarantee period: 30 days** from first use; after
that a key may be accepted as new. Documented for API callers.

## 8. Retention (point 5)

Defaults (configurable per platform, recorded in `automation_retention_policy`):
- Delivered events, deliveries, attempts: 90 days
- Idempotency keys: 30 days
- Agent executions: 180 days (reuses `p4_purge_executions`; no second purge)

Never purged: events referenced by a pending/running/held run or an unresolved delivery
(queued, delivering, failed, dead not yet resolved); dead-letter items until resolved + 90 days; replay,
dismiss and cleanup audit records (kept indefinitely); anything not yet reconciled. Purge runs daily
(1 run/day) through a controlled RPC and writes a cleanup log row.

## 9. Dead-letter recovery and alerts

Dead after 8 failed tries. Admin screen: filters (org, business, provider, workflow, event type, date),
event detail, full attempt history, latest failure, Replay (row lock + `replay_token`, one at a time,
new attempt appended), Dismiss/Resolve with required reason. Alerts: in-app banner on Automation page
when a delivery dies or 3 consecutive failures hit one workflow; no external notifier is assumed.

## 10. Customer credentials and Cloudflare

Customer-owned email/SMS/WhatsApp/CRM connections stay disabled (no confirmed per-tenant vault).
No Cloudflare Queues/Workflows; boundary documented. n8n stays optional.

## 11. Migration dependency order

```text
0014 control + canonical tables   automation_control, automation_events, automation_deliveries,
                                  automation_delivery_attempts (empty; no triggers changed)
0015 workflow registry + runs     automation_workflows, automation_workflow_versions,
                                  automation_workflow_runs, automation_workflow_run_steps, RLS
0016 idempotency                  automation_idempotency_keys + claim/complete RPCs
0017 recovery + alerts + retention replay/dismiss RPCs, automation_alerts, retention policy + purge RPC
---- operational steps A-C (pause, drain, fence) ----
0018 cut-over (single transaction) backfill same ids, switch triggers + p4_enqueue_integration,
                                  mark legacy migrated, revoke legacy claim, compatibility views
---- step E reconciliation report, then F resume ----
```

Code ships before 0018 but stays inactive until `dispatch_mode='canonical'`.

## 12. Acceptance tests (all must actually run)

Cut-over: legacy and canonical counts/ids/statuses equal; failed rows keep status, retry count, error;
no delivery claimable by both; dispatcher paused during migrate; resume only after pass; new events
appear once in canonical only.
Idempotency: identical retry returns same resource id; changed body -> 409; 10 concurrent identical
requests -> 1 record; same key in two orgs -> independent.
Signing: valid accepted; one-byte body change rejected; wrong key id rejected; timestamp 301 s old
rejected; replayed event id rejected; delivery signed with old key verifies during overlap, fails after.
Dead letter: 8 failures -> dead + alert; replay appends attempt #9 and keeps history; two concurrent
replays -> one runs; dismiss requires reason and writes audit.
Runs: matching event creates one run and its steps; non-matching condition -> run skipped with reason;
same event twice -> one run; delegation action uses P4 limits.
Tenancy: org A cannot read/edit org B workflows (RLS and server); member/viewer cannot edit; business-
scoped workflow ignores another business's event; platform workflow config hidden from orgs; only
platform admins edit platform workflows.
Retention: old delivered records purged; pending, held, unresolved dead and audit rows survive; cleanup
log written.
Independence: full flow with n8n disconnected; native delegation unchanged.

Report: `docs/phase5.6-report.md`, status CONDITIONAL until every test and reconciliation passes and a
real signed delivery to n8n is shown.
