# Stage 1 (Migration 0017) — Pre-Migration Baseline

Captured 2026-12-03 ~17:15 UTC, read-only. Migration 0017 NOT applied.

## Environment
- Staging project `2d22bf86-bb54-4300-95a6-88a10c2c236a`, backend `ycfgrzuiyebmnwksnekl`. Production `zllqqspntmqamzmsxzke`: no connection, no writes.
- `automation_control.dispatch_mode` = `legacy`.

## Migration source
- File: `docs/stage1-0017/0017_p4_stale_execution_reconciliation.sql` (verbatim copy from production checkpoint `dff4089e`).
- SHA-256: `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` (also in `docs/stage1-0017/SHA256SUMS`). Re-verify immediately before applying.

## Counts and fingerprints (public schema)
| Item | Value |
|---|---|
| Tables | 59 |
| Functions | 69 |
| Non-internal triggers | 56 |
| Policies | 83 |
| Function-definition md5 | `42d50550855dd28c4afaf457994cbfba` |
| Policy md5 | `506e61bdae24d0e54972a1956b1a6012` |
| `agent_executions` rows | 0 |
| `agent_events` rows | 0 |
| `p4_reconcile_stale_executions` / `p4_block_ambiguous_retry` | absent |
| `automation_platform_workflow_directory` reloptions | `{security_invoker=false}`; no table grants |

## `agent_executions` definition
- 20 columns: id, organization_id, business_id, agent_key, trigger_type, triggered_by, parent_execution_id, retry_of, depth (0), chain ('{}'), status ('running'), input_summary, output_summary, error_code, brief_id, started_at (now()), completed_at, duration_ms, estimated_cost (0), idempotency_key.
- `agent_executions_status_check`: running, success, no_results, paused, unavailable, rate_limited, failed, rejected.
- `agent_executions_trigger_type_check`: user, schedule, agent, retry.
- FKs: agent_registry, org_businesses (cascade), organizations (cascade), self parent/retry_of (set null).
- Trigger: `zz_p5_event AFTER UPDATE OF status … EXECUTE FUNCTION p5_capture_event()`.
- Policy: `member_reads_executions` SELECT to authenticated using `p2_role(organization_id) IS NOT NULL`.

## Migration history (drizzle.__drizzle_migrations)
| id | created_at | hash | repo file (sha256 matches) |
|---|---|---|---|
| 1 | 1795721950175 | 237d0574… | 0000_p56_staging_baseline_restore_signup_trigger.sql |
| 2 | 1795722374680 | 1470d37d… | 0001_p56_candidate_runtime_staging.sql |
| 3 | 1796228610177 | fe8a1242… | 0002_p56_recovery_fail_closed.sql |

All three rows match the three journal entries and file hashes one-to-one. The original production migrations (S1–S5, 0000–0016) were never replayed in staging; they are archived as the schema baseline in `docs/migration-baseline/` (Option A). Applying 0017 here will create staging journal entry `0003`, not `0017`.

## Table count 58 → 59
The Option A report recorded 58 tables (47 literal + 11 `org_*`). The 59th is `public.automation_workflow_opt_ins`, created by the approved candidate-runtime installation (`0001_p56_candidate_runtime_staging.sql`, verbatim `docs/automation/p56-runtime.sql`). No unexplained table.

## Rollback-and-reapply procedure (to be executed after confirmation)
1. Re-verify backend ref, hash, empty `agent_executions`, dispatch `legacy`.
2. Apply 0017 verbatim → journal `0003`.
3. Validate (constraint, grants, tenant scope, 31-min stale reconciliation, retry block, `security_invoker`), using synthetic org/business/execution fixtures.
4. Clean fixtures; confirm all affected counts return to baseline.
5. Apply rollback SQL as a new migration (`0004`) → verify counts/fingerprints equal this baseline.
6. Re-apply 0017 verbatim as `0005` → independently verify final state.

Intended final state: 0017 objects present, 59 tables, 71 functions, 57 triggers, 83 policies, `security_invoker=true`, zero synthetic rows, dispatch `legacy`. Migration history will show three extra rows (apply, rollback, reapply) — expected because the tool cannot delete history.

## Risks identified
- `zz_p5_event` fires on status updates; the stale-run test may insert an integration-outbox row via `p5_capture_event()`. Before/after counts of `automation_events`, `automation_deliveries`, `n8n_events`, `n8n_workflow_executions`, `agent_integration_events` will be compared and any synthetic rows removed. No workflows/credentials exist, and dispatch stays `legacy`, so nothing can be sent.
- Rollback restores the 8-status constraint; it would fail if any `unknown`/`abandoned` rows remained, so cleanup must precede step 5.
