# P5.6 controlled live verification — baseline and isolation gate

**Date:** 26 November 2026 UTC. Live observations: 18:15–18:16 UTC.  
**Decision:** HOLD cutover. **P5.6 NOT ACCEPTED.**  
**Current safety checkpoint:** `docs/phase5.6-hold-safety-report.md`, preserved without edits. This report supplements it; it does not replace it or authorise activation.

## Authorised scope and stopping point

Executed only read-only database/catalog inspections, safe managed schedule listings, connection availability inspection and local source inspection. No candidate DDL, live delivery, claim, callback, cleanup or replay was executed. No production records, credentials, triggers, dispatch mode, sender configuration or schedules were changed. No application code was changed or deployed.

**Stopped at the baseline/isolation gate.** Preservation checks pass, but a separately hosted test environment, dedicated receiver and test credentials have not been verified. Do not proceed to live probes from this report alone. A test organisation in the shared production database would not by itself provide sufficient isolation: its writes can fire existing production event triggers.

## 1. Independent snapshot comparison — PASS

Pinned existing snapshot: `038cdfee-b5da-4286-964e-bc45e6d012c4`. All **15 records** were rehydrated from stored JSON using source relation types and compared with live rows in both directions. **Zero record differences; zero stored record-hash mismatches; all five table fingerprints match.** No credential values, tokens, hashes of individual credentials or payloads were returned/exported.

| Source table | Live / restored | Differences | Live SHA-256 = restored SHA-256 |
|---|---:|---:|---|
| agent_integration_events | 2 / 2 | 0 | `6799083e1d644ad03472e4073a6efa2365a43d08ea403829c210d084bdb94f6e` |
| n8n_events | 5 / 5 | 0 | `3e7cdf595007993d39bb6a0f46fdf6e63f36f1f0ac75ec1bfa6b61eb9e7b9e66` |
| n8n_workflow_executions | 4 / 4 | 0 | `08e4a7cd7234fbe10e38fb70757b7f36c55e5ed796b30ad21a98b55dd7bf9d3d` |
| n8n_workflows | 1 / 1 | 0 | `7f614440697400986815e56de35854b1fe5d67dcb783091835e643fa02641cb2` |
| n8n_service_credentials | 3 / 3 | 0 | `1ac77d5ce3a9dea8000f75860292c671a76815b074866eb68034b10d16e0dddd` |

Method: SHA-256 of complete JSONB row text, then SHA-256 of concatenated row hashes ordered by source UUID. `docs/automation/p56-readonly-checkpoint.sql` contains the typed restoration method; this observation explicitly selected the above snapshot rather than relying on latest-snapshot selection.

This is a read-only backup comparison, **not a fresh backup, scratch restoration or new rollback rehearsal**. Prior restoration evidence remains in the safety checkpoint. The final fenced backup remains a separately approved future operation.

## 2. Queue and historical delivery reconciliation — PASS

- P4: **2 pending**, zero other statuses among these records.
- P5: **5 events**, **4 deliveries**; **2 queued**, **2 failed**, **0 in-flight**, **0 completed/dead/cancelled**.
- Exactly four `task.created` events each have one delivery. One `brief.generated` event is unrouted and has no delivery, as expected.
- **0 delivery orphans, 0 duplicate event/workflow pairs, 0 organisation/business mismatches** among actual delivery/event pairs. The absent delivery on the brief is not a scope mismatch.
- Both failures remain eligible under the existing eight-attempt retry rule; eligibility does not authorise replay.
- All four historical deliveries remain associated with disabled `p5_test_sink`. Full-row fingerprints prove preservation of history and all stored timestamps, not merely counts.

| Delivery | Status | Retries | Next attempt (UTC) | Lease |
|---|---|---:|---|---|
| `3368d7d2-5eda-4a3d-942a-ea7361499763` | failed | 1 | 2026-11-24 18:00:50.070898 | none |
| `a4279639-858a-4952-b837-d1a92b50384b` | failed | 1 | 2026-11-24 18:00:50.070898 | none |
| `e1c865b7-d99f-440d-9824-4cba42ea0b44` | queued | 0 | 2026-11-24 17:59:34.517468 | none |
| `d3306b75-2c81-41c8-a932-d6a282f3c6c0` | queued | 0 | 2026-11-24 17:59:34.702945 | none |

Both failed deliveries retain the historical error “simulated n8n outage”. They were not converted to dead, recreated, retried, dismissed or deleted.

## 3. Sender ownership, runtime and schedules — PASS for unchanged baseline

- Dispatch mode: **legacy** at opening and closing observations. Legacy remains the sole configured production sender; no competing sender was invoked.
- Canonical events, deliveries, attempts, workflows, versions, runs, steps, idempotency rows, recovery audit and cleanup log: **all zero**.
- Only pre-existing P5.6 append-only/snapshot trigger helpers are installed: `p56_attempts_append_only`, `p56_snapshot_immutable`, `p56_snapshot_rows_immutable`. Candidate claim/finish/inbound/recovery/cleanup runtime functions are not installed.
- Legacy claimer definition SHA-256 still matches the safety checkpoint: `0024f951e95dfa0b71cb0f419a79bcfcfe7720612f570927d96d61c0d2271b6f`.
- Source diff for sender/API/automation modules and migrations is empty. This is repository-source evidence, not a claim about a newly deployed revision.

Safe schedule metadata matched at opening and closing:

| Schedule | Active | Timing | Target |
|---|---|---|---|
| p5-n8n-dispatch | yes | `*/5 * * * *` | `/api/public/jobs/n8n-dispatch` |
| generate-morning-briefs-private | yes | `*/15 * * * *` | `/api/public/hooks/generate-briefs` |
| generate-morning-briefs | no | `*/15 * * * *` | superseded schedule; no target returned |

No schedule command or private scheduling credential was inspected or returned.

### Trigger fingerprint check — PASS after method correction

The first comparison concatenated definitions without separators, so four aggregate hashes differed from the checkpoint. Read-only follow-up reproduced the checkpoint's **newline-separated, trigger-name-ordered** method. All five hashes then matched exactly. This was a comparison-method discrepancy, **not observed trigger drift**; no trigger was modified.

```sql
SELECT c.relname,
       md5(string_agg(pg_get_triggerdef(t.oid), E'\n' ORDER BY t.tgname)) AS fingerprint
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND NOT t.tgisinternal
  AND c.relname IN ('agent_executions', 'org_briefs', 'org_mentions',
                   'org_opportunities', 'org_tasks')
GROUP BY c.relname ORDER BY c.relname;
```

| Relation | Matching checkpoint MD5 |
|---|---|
| agent_executions | `9be1eab19e13f3a24cb8eeb63ca35067` |
| org_briefs | `448c74e5dc5f717aca05ae76e890be6a` |
| org_mentions | `aaf7e9fc28890ab1c313eab98a21dc08` |
| org_opportunities | `bfff9afed8e40229e0afe78d21dfbb03` |
| org_tasks | `47ad414f904882de46885db7ae25bd29` |

## 4. Isolation readiness — BLOCKED / NOT ESTABLISHED

| Prerequisite | Evidence / result |
|---|---|
| Separate hosted test database and runtime | Not verified or provisioned in this stage. Existing laboratory configuration is loopback-only, not hosted verification. |
| Dedicated test organisation/business | No P5.6/test-automation-named organisations or businesses found in the shared database. Naming is only an inventory hint, never proof of isolation or authority. No existing organisation was selected for probes. |
| Separate test queues/workflows | Production canonical tables remain empty; no candidate DDL was installed. No P5.6/test-automation-named schema found. |
| Dedicated test receiver | Not identified/verified. No external receiver was contacted. |
| Dedicated test credentials | No P5.6-named legacy credentials found; no accessible n8n connection returned. No credential was created, linked, rotated or copied. Other external test infrastructure may exist but is not established by these observations. |
| Production exclusion | PASS for this read-only stage. No mutation or operational probe executed; no historical delivery used as a canary. |

**Do not link test integration credentials to this production project.** The existing unfenced claimer does not exclude disabled workflows at claim time; changing integration availability could affect its behaviour. A dedicated test receiver alone does not solve sender/queue isolation.

## 5. Next-stage gates — documented, NOT executed

Present these results for review before proceeding. Any later live verification must establish a separately isolated environment first, using synthetic organisations/businesses, queues/workflows, credentials and receiver storage. No shared production dispatch-mode row, legacy claimer, global workflow or historical delivery may be used as a probe target.

1. **Sender exclusion:** race test-only legacy/canonical sender replicas in the isolated environment; exactly one receiver effect and one owner. Do not invoke the production claimer. No production mode/configuration change.
2. **Signing and inbound idempotency:** dedicated test keys and receiver; verify canonical raw-body signature, key rotation and durable transactional receipt/side-effect storage; identical inbound requests return one effect and the stored response.
3. **Both ambiguous outcomes:** (a) receiver commits but acknowledgement is lost; (b) receiver never processes. Both become held unknown outcomes with no blind automatic resend. Resolve using receiver evidence; replay only after explicit authorised disposition. Test stale/late completion and preserved attempt history.
4. **Isolation:** test organisation/business A versus B and platform-versus-organisation privileges, including authenticated UI/server/database denial paths in the isolated environment.
5. **Replay/dead-letter:** synthetic failures only; concurrent admin replay creates one linked replay and preserves every historical attempt. Neither delete old attempts nor use the four historical deliveries.
6. **Retention:** only synthetic records in isolated test organisations; verify 90/30/180-day defaults and protect active runs, unresolved deliveries and required audit references. No production cleanup call or schedule.
7. **Rollback:** rehearse in isolation; compare exact queue counts, IDs, full delivery/attempt history, sender ownership/suppression manifest, pending retries and next-attempt times. Classify all receiver effects and unknown outcomes. Restoring dispatch mode alone is insufficient; no invented 60-second acceptance target.
8. **Final backup/reconciliation:** preparation and isolated rehearsal only while HOLD persists. A new final production snapshot at a fenced/drained boundary and any live cutover require separate explicit authorisation. Preserve the independent existing snapshot and all source rows.

**Immediate stop condition:** any probe reads/writes production operational data beyond explicitly permitted read-only baseline inspection, targets a production receiver/queue, or changes the existing sender's behaviour. Stop before further actions, preserve evidence, report the incident and request direction; do not attempt a corrective production mutation automatically.

## 6. Tests, failures, files and acceptance

- **Executed this stage:** read-only preservation, relationship, runtime/catalog, schedule and isolation-inventory checks described above. These are not additional executions of the isolated safety suite.
- **113 isolated tests:** prior milestone evidence only; not rerun and not evidence of production readiness.
- **Failures/discrepancies:** initial trigger hash method mismatch resolved by reproducing the newline-separated method. No unresolved preservation failure observed. Isolation readiness remains blocked; live behavioural tests remain unexecuted.
- **Rollback/restoration tests:** not rerun; no fresh fenced snapshot or new restore claimed.
- **Build:** latest existing harness log says build OK; no application code changed and no manual build/typecheck run.
- **Repository files changed:** this new report, `docs/automation/p56-cutover-runbook.md` (isolated preflight and rollback criteria), `roadmap.md` (baseline gate and blockers).
- **Migrations added/applied:** none. **Production writes/deletions:** none. **Deployment/publication:** none.
- **Unrelated existing change:** `bun.lock` was already modified on entry by a dependency-version update; left untouched and excluded from this request's commit.

| Acceptance item | Result |
|---|---|
| Source preservation and independent snapshot comparison | PASS — 15/15 rows, zero differences |
| Four historical deliveries and retry semantics preserved | PASS — full-row comparison and explicit inventory |
| Event relationships | PASS — 4 task events → 4 deliveries; 1 brief → none |
| Legacy sender/triggers/schedules unchanged | PASS — read-only definition/metadata comparisons |
| Isolated hosted test environment and receiver readiness | BLOCKED — not verified |
| Live behavioural probes and operational rollback | NOT EXECUTED — stopped at this gate |
| Production cutover | HOLD — NOT AUTHORISED |
| P5.6 overall | **NOT ACCEPTED** |