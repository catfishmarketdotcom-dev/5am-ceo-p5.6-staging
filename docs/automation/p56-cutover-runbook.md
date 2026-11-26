# P5.6 final migration runbook — HOLD

This is a preparation document. **Do not execute activation steps without a separate explicit owner approval.** The 26 November approval covers isolated development/testing only.

## Before requesting any approval

1. Run the isolated regression suite and keep results with exact candidate source revision. Repeat after any candidate SQL changes.
2. Establish and verify a separately hosted test environment before any candidate DDL or live probe. Use dedicated synthetic organisations/businesses, queues/workflows, test credentials and a dedicated test receiver. Do not link credentials to the production project or use production queues/receivers/historical deliveries. Keep the legacy sender as the sole production sender, without dispatch-mode, trigger, schedule or configuration changes. Present the baseline/isolation results before further probes; see `../phase5.6-live-baseline-isolation-report.md`.
   In that isolated environment only, verify signing/header forwarding, transactional receiver receipts and inbound idempotency. Test both receiver-processed/acknowledgement-lost and receiver-never-processed outcomes: neither permits blind automatic resend. Retention/cleanup uses only synthetic records in isolated test organisations. Stop immediately if a probe touches production operational data or alters existing sender behaviour; report evidence before further actions.
3. Verify signed-in recovery UI as a real authorised user and denial as a different organisation/member/viewer. Current preview sign-in could not match the requester; do not label UI accepted from a signed-out check.
4. Replay the full baseline/migration history on an isolated full application database. The current laboratory uses real queue migrations but minimal earlier tenancy fixtures.
5. Expand/verify supported native actions and workflow-edit permissions if the approved P5.6 scope requires them; do not silently treat the single create-task runner as the complete action registry.
6. Recheck read-only inventory and the independent backup using `p56-readonly-checkpoint.sql`. A fresh final backup must be captured **after draining/fencing**, because a sender can change records after an earlier backup. Do not replace/seal the old snapshot or delete source rows.
7. Issue a final report with signed receiver results, UI results, full replay, fingerprints, restore, rollback/reconciliation rehearsal, exact historical disposition and remaining limitations. **Wait for owner approval before pausing.**

## Approved activation only — ordered dependencies

1. Record previous sender source revision, exact old RPC definitions, trigger definitions and schedule safe metadata. Preserve credential handling through managed tools, not SQL/HTTP commands.
2. Pause the managed delivery schedule through the structured scheduling tool. Current schedule is `p5-n8n-dispatch`, `/api/public/jobs/n8n-dispatch`, every five minutes. No changes have been made during HOLD.
3. Account for manual invocations as well as schedule invocations. Drain already claimed outbound requests, allowing up to the ten-minute target lease. **The old deployed lease is two minutes, not ten**; never equate its expiry with proof the receiver did nothing.
4. At ten minutes, any unresolved remote outcome is held with immutable evidence. Do not automatically resend, finish, cancel or claim it. Activation must abort unless outcome/ownership is resolved or an explicitly approved exclusion manifest is in place. Candidate mode guard refuses unclassified in-flight rows.
5. Install additive runtime candidates through the migration tool, then the separately approved legacy fence. Enter `cutover` mode to block both claimers. Verify with competing sender calls. This step changes the legacy claimer and is **not authorised now**.
6. Capture a new independent sealed snapshot of all source records at this fenced point, plus queue/attempt/audit tables added since the earlier baseline. Restore into independent scratch relations; compare rows in both directions, counts and fingerprints. Keep the earlier snapshot.
7. Migrate workflows first, then same-ID events, then related deliveries and supported historical attempts, then run/step/idempotency/recovery metadata. Preserve status/retry/error/timestamps; add `held=true`, `hold_reason='historical_test'` for the four historical deliveries, without rewriting source status. Keep `p5_test_sink` disabled. Do not fabricate unknown attempt history; the two failures have one documented legacy failure each.
8. Switch source triggers/emission to canonical capture in one approval-gated transaction. Route platform workflows only for an explicit organisation/business opt-in. No legacy/canonical double fan-out.
9. Compare exact IDs, event/delivery links, business/org scopes, statuses, retry/attempt totals, error text, created/started/completed/next-attempt times, attempt references and zero orphans. Four task events each have one delivery; the unrouted brief has none. Two P4 `brief.ready` events remain separately identified with original IDs. Unknown outcomes and the four historical IDs are unclaimable by either sender.
10. Recheck backup/fingerprints and rollback rehearsal at the new fenced snapshot. Resume only on all passing checks and explicit authorised scope. Point the managed schedule at the canonical job only after its route and credentials have been verified. No such job route/schedule has been installed yet.

## Explicit disposition of four historical deliveries

All four belong to `p5_test_sink`, organisation `f314ca43-2ad9-41fa-890c-e734a8fbe13a`, business `a63acd97-73e6-4a5f-997f-990a82ecf279`.

- `3368d7d2-5eda-4a3d-942a-ea7361499763` and `a4279639-858a-4952-b837-d1a92b50384b`: preserve `failed`, retry count 1, recorded error and next-attempt timestamp. **HOLD / test-origin retryable; not dead, not automatically replayed.**
- `e1c865b7-d99f-440d-9824-4cba42ea0b44` and `d3306b75-2c81-41c8-a932-d6a282f3c6c0`: preserve `queued`, retry count 0. **HOLD / test-origin unattempted.**

No permanent deletion, dismissal or replay has been authorised. Future replay requires documented intended use and receiver evidence; unknown outcomes additionally require receiver confirmation that replay is safe. Candidate legacy fence excludes these IDs even if the workflow is enabled accidentally; it is NOT installed yet.

## Rollback boundaries

- **Before canonical sends:** remain fenced, preserve source rows, set canonical copies unclaimable/superseded through additive ownership metadata, verify untouched legacy rows, restore old trigger definitions and resume the previous sender through managed scheduling tools only after the same reconciliation gates pass.
- **After any canonical attempt:** do NOT blindly return mode to `legacy`. Old queue rows still look queued/failed. Build a per-delivery manifest of canonical successes, failures, in-flight and unknown outcomes. Keep every canonical-attempted or uncertain mapped delivery suppressed in the fenced legacy claimer. Preserve attempts and audit. Do not restore the unfenced 0013 claimer while copied source records could be resent.
- Canonical pending rows with no attempted remote work can be returned to legacy ownership only after exact scope/link/status reconciliation. Canonical-delivered and unknown rows cannot.
- Restore original sender code and schedule, but keep necessary duplicate-suppression fence/manifest until the receiving system and reconciliation prove rollback safe. Archive compatibility copies; never delete/overwrite historical records to manufacture a clean rollback.
- **A full post-send rollback has not been performed in production.** Current rehearsal demonstrates candidate suppression and source preservation, not recovery from every receiver outcome.
- **Operational rollback acceptance:** isolated rehearsal must compare queue counts and IDs, complete delivery/attempt history, sender ownership and suppression/disposition evidence, pending retries and next-attempt timestamps. Verify receiver-side effects and ambiguous outcomes. Dispatch-mode restoration alone is not acceptance; no fixed recovery-time promise is established by current evidence.

P5.6 remains **NOT ACCEPTED**. This runbook is not cutover approval.
