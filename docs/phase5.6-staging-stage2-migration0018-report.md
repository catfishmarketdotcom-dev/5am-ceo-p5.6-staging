# Phase 5.6 — Staging Stage 2: Migration 0018 (Per-Run Usage Recording)

Date: 2026-12-03. Environment: staging project `2d22bf86-bb54-4300-95a6-88a10c2c236a`, backend `ycfgrzuiyebmnwksnekl`. Production backend `zllqqspntmqamzmsxzke`: no reads beyond the read-only code snapshot, no writes.

**Result: 0018 installed and validated in staging. 23/23 validation checks pass. Rollback SQL verified to restore the exact Stage 1 baseline. One deviation from the approved procedure (rollback was rehearsed in an aborted transaction, not committed then reapplied) — see §5.**

## 1. Pre-flight
| Check | Result |
|---|---|
| Active backend | `ycfgrzuiyebmnwksnekl` (staging), PostgreSQL 17.12 |
| Stage 1 final state | 59 tables / 71 functions / 57 triggers / 83 policies; 10-status check; `security_invoker=true`; `p4_block_ambiguous_retry` + `zz_p5_event` present |
| `agent_executions` rows | 0 |
| Dispatch | `legacy` |
| Outbox/events | n8n_events 0, automation_events 0, deliveries 0, attempts 0, workflow executions 0, integration events 0, agent_events 0 |
| 0018 source | production snapshot `dff4089e`, `drizzle/migrations/0018_agent_execution_provider_usage.sql` |
| 0018 SHA-256 | `457bc14a8fd34e6dae31d1319d19ed0e800fc8fa353550e260793d3912dd1227` — matches approval |
| Baseline saved | `docs/stage2-0018/baseline-pre.txt` (counts, function/policy/trigger fingerprints, columns, constraints, dispatch, row counts) |

Baseline fingerprints: `fn_fp=e67fac629b3d400a05c396e82269cb81`, `pol_fp=a40867bdf2b9f34c330fa2e1c6e10869`, `trg_fp=90708217176f7d819b54fe3e77dd527e`.

## 2. Installation and migration history
Applied verbatim via the migration tool as `drizzle/migrations/0006_p4_agent_execution_provider_usage.sql`. `diff` against the source: identical; SHA-256 `457bc14a…1227` (recorded in `docs/stage2-0018/SHA256SUMS`).

Staging migration history (repository journal): 0000 baseline/signup trigger, 0001 candidate runtime, 0002 recovery fail-closed, 0003 0017 apply, 0004 0017 rollback, 0005 0017 reapply, **0006 0018**. (The sandbox role cannot read `drizzle.__drizzle_migrations` directly; the tool confirmed application and the schema check below confirms the change is live.)

## 3. Validation (raw: `docs/stage2-0018/test-run-raw.txt`, script: `test-suite.sql`)
Synthetic orgs A/B, businesses A, A2, B, random user UUIDs (owner, manager, viewer, cross-tenant owner), three runs. Single DO block ending in `RAISE EXCEPTION`, so all fixtures rolled back.

| # | Check | Result |
|---|---|---|
| T1 | `provider_usage` NOT NULL, default `'{}'::jsonb`, new rows `{}` | PASS |
| T1b | Non-object value rejected by constraint (23514) | PASS |
| T2 | anon no EXECUTE; ACL `postgres, authenticated, service_role` only (no PUBLIC); SECURITY DEFINER; `search_path=public` | PASS |
| T2b | Anon call → 42501 permission denied | PASS |
| T3 | Non-member → 42501 | PASS |
| T4 | Owner of org B on org A run → 42501 | PASS |
| T5 | Viewer → 42501 | PASS |
| T6 | Run with org A + business of org B → 42501 Business access is unavailable | PASS |
| T6b | Archived business → 42501 | PASS |
| T7a–b | Unsupported/non-object envelope → 22023 | PASS |
| T7c–d | Unsupported ai/search sub-field → 22023 | PASS |
| T7e | Invalid cost status → 22023 | PASS |
| T7f | Negative value → 22023 | PASS |
| T7g | Non-numeric value → 22P02 (rejected, though by cast rather than a named message) | PASS |
| T7h | Unknown execution → 22023 | PASS |
| T7 | Usage still `{}` after all rejections | PASS |
| T8 | Owner records AI tokens + Firecrawl search, provider_reported | PASS |
| T9 | Repeated call **replaces** the whole object (missing fields reset to 0/null, status `unknown`); it does not accumulate | PASS (documented) |
| T10 | Partial usage (AI tokens, no cost; search 1 request 0 results) stored with `cost_status=unknown`, `cost_credits=null` | PASS |
| T11 | Run status unchanged (`running`) by usage updates | PASS |
| T12 | Usage-only updates: n8n_events 0→0, agent_events 0→0, automation events/deliveries 0 — `zz_p5_event` (`AFTER UPDATE OF status`) did not fire | PASS |
| T13 | service_role records usage on org B run | PASS |
| T14 | Run finished `failed`; a later invalid usage call is rejected, status stays `failed`, usage unchanged, no events from the rejected call (control: the status change itself produced 1 n8n_event, as expected) | PASS |

Post-test: all row counts back to zero, profiles = 1 (original account preserved), dispatch `legacy`.

## 4. Usage-recording behaviour
- **Replace, not accumulate.** Each call writes a complete normalised object. Callers must send cumulative totals (the production orchestrator accumulates in memory and writes once before finishing). Two writers on the same run would overwrite each other — last write wins under the row lock.
- **Unknown cost** is stored as `cost_status=unknown` with `null` credits, never as 0.
- **Outcome independence.** Usage writes never touch `status`; a failed usage write cannot change or mask the execution outcome. Whether the caller surfaces a usage-write error is application code (not transferred in this stage).
- **Authority** is business-scoped: any active owner/admin/manager of the run's organisation and active business may write usage, including for runs they did not start (T10 verified with a manager). Not `triggered_by`-scoped — unchanged from the readiness review.

## 5. Rollback and reapplication — deviation
The committed rollback migration was **refused by the platform's breaking-change guard** (`DROP COLUMN` is blocked by the project's "Execute backward incompatible database migrations" setting, currently Never allow). I did not change that setting.

Instead the exact rollback SQL ran inside an aborted transaction (raw: `rollback-rehearsal-raw.txt`). Inside it, staging matched the pre-migration baseline exactly: 59/71/57/83, `fn_fp`, `pol_fp`, `trg_fp` identical to `baseline-pre.txt`, original 20 columns and 8 constraints, dispatch legacy. Because the transaction aborted, nothing was committed, so reapplication was not needed: the installed migration remains the byte-identical file from §2.

What this does **not** prove: a committed rollback followed by a recorded reapply through the migration runner. To do that literally, the owner would set the permission above to "Ask each time"; I would then commit the rollback and reapply.

Data-loss implication of a real rollback: all `provider_usage` values are deleted; run records remain.

## 6. Final Stage 2 state (independently re-read: `final-0018.txt`)
59 tables · 72 functions · 57 triggers · 83 policies · `provider_usage` column + `agent_executions_provider_usage_object` constraint present · grants anon=false / authenticated=true / service_role=true · Stage 1 protections intact (10-status check, `security_invoker=true`, both triggers enabled, policy and trigger fingerprints unchanged from baseline) · no synthetic rows · dispatch `legacy`.

## 7. Outstanding risks
1. Rollback proven only in-transaction (§5).
2. Replace semantics: concurrent writers or partial re-sends lose earlier totals.
3. Business-scoped write authority (not initiator-scoped).
4. Non-numeric input fails with a raw cast error (22P02) rather than a named validation message.
5. Stage 1 event-classification finding (`unknown` → `agent.execution.completed`) remains open and unchanged; usage writes do not interact with it.

Not done (out of scope): shared code transfer, Business Discovery, model changes, trigger changes, production. P5.6 remains NOT ACCEPTED. Production cutover remains ON HOLD. Stage 3 requires separate approval.
