# P5.6 hold-stage safety report

**Date:** 26 November 2026 (UTC)  
**Owner decision:** HOLD; live cutover not authorised.  
**Acceptance:** **P5.6 NOT ACCEPTED.** Isolated safety-development checks pass; production activation and live acceptance remain outstanding.

## 1. Scope and production preservation

Authorised: develop/test sender exclusion, expiry/late completion, historical quarantine, signing, inbound idempotency, recovery and cleanup; prepare reconciliation and the eventual runbook.

Not performed: migrations on the project backend, production data writes/deletes, live sender pause/change, schedule changes, legacy trigger changes, queue switch, publication/deployment or workflow reactivation. Candidate SQL is deliberately outside `drizzle/migrations`; no journal or generated database types changed.

Live read-only checks before/after work confirm:

- Dispatch mode remains `legacy`; canonical events = 0 and deliveries = 0.
- `p5_test_sink` remains disabled.
- P4 queue: 2 pending; no in-flight, completed, failed or dead rows in the two-row inventory.
- P5 delivery queue: 2 queued, 2 failed, 0 delivering/completed/dead/cancelled; all four preserve their records.
- Five n8n event records have the exact mapping in section 3. No delivery orphans or organisation/business mismatches.
- `p5-n8n-dispatch` remains active, `*/5 * * * *`, same `/api/public/jobs/n8n-dispatch` target. Private brief schedule remains active every 15 minutes; the old superseded brief schedule remains inactive.
- All five source-table SHA-256 fingerprints still match the existing independent snapshot.
- `git diff` for the old sender modules, existing `/api/v1` handlers and live dispatch route is empty.

Legacy claimer definition SHA-256 at final check: `0024f951e95dfa0b71cb0f419a79bcfcfe7720612f570927d96d61c0d2271b6f`. No tool was used to replace it.

Legacy trigger-definition fingerprints remained identical to the opening read:

| Source | Definition fingerprint (MD5; drift check only) |
|---|---|
| agent_executions | 9be1eab19e13f3a24cb8eeb63ca35067 |
| org_briefs | 448c74e5dc5f717aca05ae76e890be6a |
| org_mentions | aaf7e9fc28890ab1c313eab98a21dc08 |
| org_opportunities | bfff9afed8e40229e0afe78d21dfbb03 |
| org_tasks | 47ad414f904882de46885db7ae25bd29 |

## 2. Backup restoration and fingerprints

Existing independent snapshot: `038cdfee-b5da-4286-964e-bc45e6d012c4`, 15 records. It was not modified or replaced during HOLD.

This stage repeated a **read-only typed restoration**: each stored JSON record was rehydrated using its source relation's record type, without reading the source to construct it, then compared with live records in both directions. Zero differences in all five relations. This is a fresh verification of the existing backup, **not a newly captured final backup** and not a new physical full-database restore. The prior stage's scratch-table restore remains historical evidence; a fenced fresh snapshot and scratch restoration are still required immediately before cutover.

| Source | Restored/live | Differences | Restored SHA-256 = live SHA-256 |
|---|---:|---:|---|
| agent_integration_events | 2/2 | 0 | 6799083e1d644ad03472e4073a6efa2365a43d08ea403829c210d084bdb94f6e |
| n8n_events | 5/5 | 0 | 3e7cdf595007993d39bb6a0f46fdf6e63f36f1f0ac75ec1bfa6b61eb9e7b9e66 |
| n8n_workflow_executions | 4/4 | 0 | 08e4a7cd7234fbe10e38fb70757b7f36c55e5ed796b30ad21a98b55dd7bf9d3d |
| n8n_workflows | 1/1 | 0 | 7f614440697400986815e56de35854b1fe5d67dcb783091835e643fa02641cb2 |
| n8n_service_credentials | 3/3 | 0 | 1ac77d5ce3a9dea8000f75860292c671a76815b074866eb68034b10d16e0dddd |

Fingerprint method: SHA-256 of each complete PostgreSQL JSONB record; table SHA-256 over the concatenated record fingerprints ordered by source UUID. No credential contents were exported or returned. Reproducible read: `docs/automation/p56-readonly-checkpoint.sql`.

## 3. Exact historical event-to-delivery reconciliation

The previous statement that two events each had two deliveries was incorrect. **Four task events each have one delivery; the fifth brief event has none.** This correction is also recorded in the earlier report.

| Event ID | Event type | Delivery ID | Preserved status | Retry count | Explicit disposition |
|---|---|---|---|---:|---|
| 716f5ac8-ba7e-4537-bc15-c2f84c196ad5 | task.created | 3368d7d2-5eda-4a3d-942a-ea7361499763 | failed | 1 | HOLD; retryable test failure, not dead |
| d84052e1-af0b-4882-95ac-a65061f8094b | task.created | a4279639-858a-4952-b837-d1a92b50384b | failed | 1 | HOLD; retryable test failure, not dead |
| 3a2e80ae-351d-4539-a01b-16f8d6685492 | task.created | e1c865b7-d99f-440d-9824-4cba42ea0b44 | queued | 0 | HOLD; unattempted test delivery |
| 9bd9c98a-d51f-4dee-88af-79345a9c4b66 | task.created | d3306b75-2c81-41c8-a932-d6a282f3c6c0 | queued | 0 | HOLD; unattempted test delivery |
| 6e8295af-be2d-4d87-b093-9288882844f7 | brief.generated | none | unrouted event | n/a | No workflow delivery existed; do not fabricate one |

All four delivery/event pairs belong to organisation `f314ca43-2ad9-41fa-890c-e734a8fbe13a`, business `a63acd97-73e6-4a5f-997f-990a82ecf279`, workflow `p5_test_sink`. The unrouted brief belongs to business `bc026c0b-984d-4405-a8a7-d43fc8bab417` in that organisation.

Both failed rows retain error **“simulated n8n outage”** and next attempt `2026-11-24T18:00:50.070898+00:00`. Both queued rows retain their original due times. No classification rewrites their historical status/error/time. No replay, dismissal, deletion or permanent disposition was performed.

P4 pending events remain separately identified: `34e42a51-3ac5-4de5-881a-c8ab7e146dc2` and `ff0afa2f-db22-4042-bad4-1098a134f901`, both `brief.ready`.

Current checks: 5 P5 events; 4 related deliveries; **0 orphans, 0 scope mismatches, 0 in-flight**. Same-ID canonical backfill has **not** been executed during this stage; earlier scratch mapping evidence is not described as production migration.

## 4. Sender exclusion, timeout and rollback rehearsal

Actual PostgreSQL transactions on a dedicated loopback database (up to 50 independent connections), using real P5/P5.6 queue migrations and candidate functions:

- 40 competing claimers: 40 unique deliveries, each claimed exactly once.
- 40 racing dispatchers for one event: exactly one actual loopback HTTP request.
- 20 competing old/new claimant pairs: `cutover` allows neither; `canonical` allows the canonical copy; a later return to legacy suppresses the unchanged queued legacy copy after canonical completion.
- Fresh untouched legacy event is eligible only while legacy is elected.
- A shared control-row lock blocks a competing mode update until the claim transaction finishes.
- Activation is refused while either generation has unclassified in-flight work.
- Lease interval is exactly **600 seconds**. A pre-expiry receipt succeeds. Clock-shifted expiry holds the record as `outcome_unknown`; late successful completion remains held and cannot release it; stale tokens cannot finish it.
- Timeout tests shifted a laboratory lease into the past; **a wall-clock ten-minute hosted drain was not run**.
- Twenty simultaneous replay requests produce one replay token. Eight recorded failures produce dead-letter + alert; approved replay appends attempt 9 and preserves attempts 1–8.
- Rollback suppression is tested against the candidate legacy fence, not the deployed claimer. Original source records remain unchanged by this work, proven by source fingerprints.

The prior scratch rollback only demonstrated scratch copies being set aside and source preservation. A complete rollback after arbitrary real receiver side effects is **not verified**. The new runbook explicitly prohibits restoring an unfenced legacy claimer after canonical attempts; it requires a durable per-delivery suppression/disposition manifest and receiver evidence.

## 5. Signed delivery and inbound duplicate protection

Developed but not activated:

- Outbound adapter serialises/hash/signs the exact same raw body, uses approved HMAC-SHA256 v1, key-ID lookup and Web Crypto constant-time verification. An independent Node HMAC implementation produces the same signature.
- Timestamp ±300 seconds, body tamper, unknown/inherited key IDs, newline injection, replay and old/new key rotation are tested.
- Redirects are not followed. Provider response bodies are not logged/persisted. Ambiguous network outcomes use an explicit held state rather than automatic retry.
- Stable `Idempotency-Key` = delivery UUID on outbound retries. Actual receiver durable deduplication is still required; sender fencing alone cannot guarantee exactly-once remote side effects.
- Inbound candidate transaction commits the resource and stored idempotency response together. Forty concurrent identical HTTP calls produce one task and one resource ID. Changed body returns 409; another business is denied; same key in two organisations is independent. A failing transaction leaves neither a task nor a stuck processing key.
- Guarantee is 30 days from acceptance. Expired/processing/unresolved records are treated conservatively by cleanup. Existing `/api/v1` handlers remain untouched and **do not yet use this candidate**.
- Supported inbound handlers are task create/update, opportunity create and workflow result; only task-create end-to-end HTTP flow and generic atomic/scoping behaviour were exercised here. Full callback/update/opportunity live acceptance remains open.

Signing secret names and n8n connection credentials are absent from configured project secrets. No secret was added. The real connector's forwarding of signature/idempotency headers and receiver storage remains unverified.

## 6. Recovery, native runs and cleanup

- Recovery candidate requires verified platform admin or organisation owner/admin, exact organisation/business, reason, row lock and receiver/disposition evidence for held outcomes. Viewer/other-organisation/wrong-business denial tests pass. Replay retains history; dismiss/confirmation appends audit.
- A Recovery tab is added to the existing platform automation screen. It reads only the selected business; controls reject changes while mode is legacy. **Signed-in UI recovery is not verified**: requester session lookup found no matching app account. No new test user or organisation was created on production merely to bypass that limitation.
- Preview check: `/` returns 200 with correct title; protected automation redirects to `/auth`; no runtime errors. This verifies the sign-in gate, **not** successful administration. No claim is made that an empty/signed-out flow proves recovery accepted.
- Deterministic native candidate supports three fixed condition types and one create-task action, with a persisted run and condition/action steps. Matching and nonmatching events are exercised with actual database task writes; duplicate invocation does not create a second task. Native-only claims do not require n8n.
- Unsupported native actions/multiple actions are rejected, not simulated. Full workflow editing, additional action registry/delegation and broader workflow permission UI remain P5.6 work, not silently moved to P6.5.
- Cleanup removes an eligible 91-day terminal event but preserves pending/held/active-run/audit-linked records; concurrent recovery locks cause cleanup to skip contested records. Cleanup log is written. 90/30/180-day defaults are asserted concretely. No cleanup schedule or 180-day agent purge is activated.

## 7. Tests, failures and build evidence

Final command:

```sh
bun test src/lib/phase0.test.js src/lib/phase1.test.js src/lib/phase2.test.js \
  src/lib/phase3.test.js src/lib/phase4.test.js src/lib/phase5.test.js \
  src/lib/phase56.test.js src/lib/automation/phase56.integration.test.js
```

**113 passed, 0 failed, 243 assertions, 8 files.** Final raw output: `docs/automation/hold-test-results.txt`. Tests use only `127.0.0.1:55456` and loopback HTTP receivers, with disposable databases and literal laboratory credentials. Earlier hosted integration suites were not rerun and are not included in this count.

Failures encountered and corrected:

1. Laboratory account startup: missing OS account utilities/PAM; corrected by unprivileged local account and direct privilege dropping. No production access used.
2. First setup run: shared PostgreSQL roles already existed; fixture role creation made repeatable.
3. Next run: ten reported failures, largely cascading after the local `service_role` lacked its real BYPASSRLS characteristic; corrected fixture role model. Cleanup also had a PL/pgSQL alias ambiguity, corrected.
4. Additional regression initially mixed incidental legacy events generated by earlier native-task fixtures into a one-event assertion; isolated those local fixtures and reran without weakening the one-event assertion.
5. Transient preview type errors from a TypeScript test without Bun types and a malformed edit were corrected; tests now use the project's JavaScript convention. Latest harness build is **OK**. No manual application build/typecheck was run.

**Unresolved failed tests:** none in the final executed suite. **Unverified tests are not counted as passes.**

## 8. Changed files and migrations

**Migrations applied/added to migration discovery:** none. Generated database types/journal/snapshots unchanged.

Changed existing files:

- `AGENTS.md` — isolation, unknown-outcome and atomic-idempotency architecture rules.
- `roadmap.md` — owner hold and stage gates.
- `src/lib/automation-signing.ts` — strict canonical input/key handling; no non-null assertions.
- `src/lib/phase56.test.js` — independent signing, timeout/guarantee and hold tests.
- `src/routes/_authenticated/dashboard.automation.tsx` — Recovery tab.
- `docs/phase5.6-report.md` — hold-stage evidence link/status.
- `docs/phase5.6-precutover-report.md` — corrected mapping/hold decision.

New files:

- `src/lib/automation/contracts.ts`
- `src/lib/automation/transport.server.ts`
- `src/lib/automation/inbound.server.ts`
- `src/lib/automation/dispatcher.server.ts`
- `src/lib/automation/phase56.integration.test.js`
- `src/lib/automation/test-fixtures/bootstrap.sql`
- `src/lib/automation.functions.ts`
- `src/components/automation-recovery.tsx`
- `docs/automation/README.md`
- `docs/automation/p56-runtime.sql`
- `docs/automation/p56-legacy-fence.sql`
- `docs/automation/p56-readonly-checkpoint.sql`
- `docs/automation/p56-cutover-runbook.md`
- `docs/automation/hold-test-results.txt`
- `docs/phase5.6-hold-safety-report.md`

## 9. Acceptance matrix and unresolved risks

| Criterion | Result |
|---|---|
| Production sender/data/schedules/triggers unchanged | PASS — live read-only checks/source diff |
| Existing independent backup rehydration/fingerprints | PASS — 15 rows, zero differences; not a fresh final backup |
| Exact event/delivery mapping and held classification | PASS — live read-only checks; four original statuses preserved |
| Concurrent sender exclusion/retry/replay | PASS in laboratory; NOT installed or proven on hosted sender |
| 600-second expiry/late sender | PASS clock-shifted laboratory checks; wall-clock/hosted drain UNVERIFIED |
| HMAC signing/inbound atomic idempotency | PASS candidate tests; real connector/receiver UNVERIFIED |
| Recovery permission/replay/audit/cleanup | PASS candidate database tests; signed-in UI UNVERIFIED |
| Deterministic run/step history | PASS restricted candidate; complete action/edit scope OUTSTANDING |
| Fresh fenced backup/full migration reconciliation/rollback | NOT EXECUTED — requires later approved operations and complete rehearsal |
| Live cutover | HOLD — NOT AUTHORISED |
| P5.6 overall | **NOT ACCEPTED** |

Important limits before requesting live approval:

1. Production still has the original unfenced two-minute claimer. It does not filter disabled workflows at claim time; dispatch skips the external call when disabled but may record a failed attempt if a connector is configured. **Do not connect/reactivate production during HOLD** without addressing this. The candidate stronger quarantine/fence is tested but not installed.
2. Remote exactly-once effects depend on receiver transactional deduplication. n8n is not connected; no real signed acceptance/callback or ambiguous-outcome resolution is verified.
3. Signing keys/rotation operations are not configured. Seven-day overlap is an operational procedure, not automatic key expiration.
4. Signed-in administration, full baseline replay, all inbound operations, complete workflow permissions/actions, 180-day agent retention protection and hosted drain/retention require further verification/implementation before final phase acceptance.
5. The fresh final snapshot and physical rollback/reconciliation rehearsal must run at the eventual fenced boundary, after separate approval. A backup taken now cannot guarantee no subsequent sender activity.
6. Post-send rollback cannot simply restore the old queue/sender: unchanged source rows can resend completed effects. The suppression manifest/receiver evidence gate is mandatory and not yet exercised against production.

**Decision:** maintain HOLD. Do not request or infer cutover permission from these laboratory passes. Continue outstanding non-disruptive work; issue another complete final report and wait for explicit owner approval before pausing anything.
