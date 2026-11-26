# Phase 5.6 — Native Automation Remediation: Acceptance Report (IN PROGRESS)

Plan: `.lovable/plan/p5-6-native-automation-remediation-revised-implementation-pl-2026-11-25.md` (approved).

## Done
| Step | Evidence |
|---|---|
| Live state verified | 2 P4 pending events; 5 P5 events; 4 deliveries (2 queued, 2 failed at try 1/8, "simulated n8n outage", workflow `p5_test_sink` disabled, no live lease); 1 global workflow |
| Migration 0014 (additive, empty tables) | `drizzle/migrations/0014_p56_canonical_automation_tables.sql`: control switch (mode `legacy`), canonical events/deliveries/append-only attempts, platform/org workflows + versions, runs + steps, idempotency keys (30-day guarantee), alerts, recovery audit, retention policy (90/30/180/90), cleanup log. RLS on all. No trigger, schedule or existing data changed |
| Signing v1 | `src/lib/automation-signing.ts`; 8 tests in `src/lib/phase56.test.js` pass (valid, body tamper, unknown key, 301 s expiry, replay, rotation, wrong secret) |

## Files changed
- drizzle/migrations/0014_p56_canonical_automation_tables.sql (+ meta)
- src/integrations/supabase/types.ts (regenerated)
- src/lib/automation-signing.ts, src/lib/phase56.test.js
- docs/phase5.6-report.md, roadmap.md

## Tests run
`bun test src/lib/phase56.test.js src/lib/phase5.test.js` — 17 pass, 0 fail.

## Remaining (not started)
0015 RPCs (claim/finish with mode fence, idempotency claim/complete, replay/dismiss, purge, condition/action runner);
dispatcher + adapters + signing secrets; inbound `Idempotency-Key` on `/api/v1`; admin dead-letter/workflow UI;
cut-over steps A–G (pause schedule, drain, fence, backfill, reconcile, resume); live tenancy/idempotency/
dead-letter/retention tests.

## Acceptance: NOT ACCEPTED (in progress)

## Hold-stage update — 26 November 2026

The owner explicitly refused cutover and authorised non-disruptive development/testing only.
See `docs/phase5.6-hold-safety-report.md` for the complete changed-file list, tests, corrected event mapping,
read-only restoration/fingerprint results, failed-test corrections, remaining risks and acceptance matrix.
Candidate SQL lives in `docs/automation/`, NOT in migration discovery; no migration, production data write,
live sender change, schedule change, legacy trigger change or deployment was performed during this stage.
The signed adapter, transactional inbound handler, recovery controls and deterministic single-action runner
are developed but are not connected to production automation. P5.6 remains **NOT ACCEPTED**.
