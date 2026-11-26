# P5.6 Pre-Cutover Safety Checkpoint

Status: **AWAITING OWNER APPROVAL** — live sender NOT paused. P5.6 NOT ACCEPTED.

## Read-only inventory (2026-11-25, 11:46 UTC)
| Source | State | Count | Leased now |
|---|---|---|---|
| agent_integration_events (P4 outbox) | pending | 2 | – |
| n8n_events (P5) | all | 5 | – |
| n8n_workflow_executions | queued | 2 | 0 |
| n8n_workflow_executions | failed (retryable, held) | 2 | 0 |
| n8n_workflow_executions | completed / dead | 0 | 0 |
| automation_events / deliveries (canonical) | all | 0 | 0 |

## Commitments for the next phase (each gated)
1. **Backup**: copy every row of the P4/P5 queue, event, execution, workflow and credential-metadata tables into an append-only `automation_cutover_snapshot` (row JSON + SHA-256 per row + table checksum). Verified by restoring into a temp table and comparing counts and checksums before anything else runs.
2. **Inventory**: re-taken at cutover time; pending / in-flight / completed / failed / dead counts by table, status, workflow and business.
3. **Rollback**: control switch back to `legacy`, re-enable P5 triggers, restore the managed schedule, mark canonical rows created by the cutover as `superseded` (never deleted). Legacy rows are never modified, so rollback restores the old sender exactly. Rehearsed before go-live.
4. **Atomic sender coordination**: one control row locked `FOR UPDATE`; each claimer checks mode inside the same transaction as its claim. Mode change waits for the lock, so legacy and canonical claimers cannot both hold an event. Unique `(source_event_id, workflow)` blocks duplicate deliveries.
5. **Reconciliation**: per-ID match of event IDs, statuses, retry counts, last errors, timestamps and event→delivery links; zero orphans; legacy failed rows keep `failed` + full history. Any mismatch aborts and rolls back.
6. **In-flight timeout**: drain waits for leases up to 10 minutes; expired leases are released back to queued with an attempt record `drain_timeout`; anything still unresolved stops the cutover in legacy mode.
7. **No delete/overwrite**: legacy tables get row counts and checksums before and after; any difference fails the cutover. Migration uses inserts only into canonical tables.
8. **Final pre-cutover report** with backup checksums, rehearsed rollback and fresh inventory, delivered for explicit approval **before** the schedule is paused.
