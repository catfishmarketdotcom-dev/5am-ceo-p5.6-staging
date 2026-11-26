# P5.6 Final Pre-Cutover Report

Date: 2026-11-25 · Status: **HOLD — cutover not authorised** · P5.6 **NOT ACCEPTED**

Superseded safety evidence: `docs/phase5.6-hold-safety-report.md` (2026-11-26). Do not use this earlier report as cutover permission.

Scope approved and done: backup, restoration test, fingerprints, rollback rehearsal, reconciliation dry-run.
Not done (not approved): live sender pause, schedule/trigger changes, queue switch, cutover. Control mode is still `legacy`. The new automation tables still hold 0 records.

## Changes
- Migration `0015_p56_cutover_snapshot_store.sql`: independent backup store (`automation_cutover_snapshots`, `automation_cutover_snapshot_rows`). It has no links to legacy or canonical queue tables, records can only be added, and only platform admins can read it.
- Migration `0016_p56_snapshot_seal_once.sql`: a backup's counts and fingerprints can be written once, then are locked.
- Data: backup `038cdfee-b5da-4286-964e-bc45e6d012c4` (15 records). No production record was edited or deleted.

## Backup and fingerprints (SHA-256 for each record, plus a SHA-256 per table over the record fingerprints in ID order)
| Table | Backup | Live | Fingerprint match |
|---|---|---|---|
| agent_integration_events | 2 | 2 | yes |
| n8n_events | 5 | 5 | yes |
| n8n_workflow_executions | 4 | 4 | yes |
| n8n_workflows | 1 | 1 | yes |
| n8n_service_credentials (hashed tokens only) | 3 | 3 | yes |

## Restoration test
Records were rebuilt from the backup alone into scratch tables, then compared field by field with the live tables in both directions. Result: 0 differences in all 5 tables. Tamper tests: deleting a backup record and rewriting the sealed counts were both **rejected**.

## Reconciliation dry-run (rebuilt from the backup only, into scratch copies of the new tables)
- Events: 7 legacy (5 n8n + 2 P4) → 7 mapped, 0 duplicates. Each keeps its legacy table and legacy ID.
- Deliveries: 4 → 4 mapped, 0 field mismatches (event link, retry count, last error, next attempt, created and completed times), 0 orphans.
- Retry semantics: the 2 failed deliveries stay `failed`. They keep retries=1, the error "simulated n8n outage" and their scheduled next attempt. They are not turned into new events or set to `dead`.
- Correction, verified 2026-11-26: each of four `task.created` events has exactly one delivery (two failed, two queued). The fifth `brief.generated` event is unrouted and has no delivery. The earlier two-events/two-deliveries statement was incorrect; exact IDs are in the hold-stage report.
- Unclear outcomes (started, never completed): 0 at present. During a cutover, any such delivery is marked `outcome_unknown`. It is **never resent automatically**. It is checked with the receiver using its idempotency key or provider reference, then confirmed or released by an admin.

## Rollback rehearsal
New-table copies were marked `superseded` (4/4), not deleted. Legacy delivery records were verified byte-identical afterwards. Rollback = mode back to `legacy`, with no changes to legacy records.

## Gate (first issue found)
- The new delivery table requires a workflow, so workflows must be migrated **before** deliveries. The rehearsal failed until workflows were mapped. This is now ordered first in the cutover script.

## Unresolved risks
1. All 4 deliveries belong to the disabled test workflow `p5_test_sink`. Their next-attempt times have already passed. If that workflow is enabled before the cutover, the old sender will send them.
2. The rehearsal ran on scratch copies. Atomic sender fencing, draining leases and the 10-minute timeout are not yet proven under real concurrency.
3. The receiver (n8n) is not connected, so checking unclear outcomes with the receiver cannot be tested live.
4. The backup reflects 2026-11-25. A fresh backup and recheck must be taken right before cutover.
5. Not yet built: signed dispatcher, inbound idempotency endpoints, admin interface, retention jobs, live acceptance tests.

## Decision requested
Owner decision: HOLD. Continue isolated development and tests only. No cutover approval is requested while remaining safety gates are open.
