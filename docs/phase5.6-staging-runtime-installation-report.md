# Phase 5.6 — Staging Candidate Runtime Installation Report

Status: **PARTIAL — runtime installed; functional runtime and sign-up tests BLOCKED. Stopped for review.**
Scope: staging backend `ycfgrzuiyebmnwksnekl` only. Production (`zllqqspntmqamzmsxzke`) was not touched.
P5.6 NOT ACCEPTED · production on legacy dispatch · cutover ON HOLD.

## 0. Three-way separation (kept)
- Historical archive: `docs/migration-baseline/` (22 files, SHA256SUMS) — unchanged.
- Staging baseline: Drizzle 0000 (sign-up trigger restore) + seed rows.
- New candidate migrations: Drizzle 0001 (this stage).
This is a synchronised baseline, **not** a proof of clean replay of the 22 archived files.

## 1. Installation
- Source `docs/automation/p56-runtime.sql` SHA-256 `c18505efe3226826081c8de58425079623f748d169c6d1db55d952244c924e8a`, identical to the read-only production repository copy, checked immediately before submission.
- Applied as `drizzle/migrations/0001_p56_candidate_runtime_staging.sql`. `diff` against the source: identical except the missing final newline (file SHA-256 `1470d37d…f20a3b` differs for that reason only).
- Preconditions confirmed before applying: `held`/`hold_reason`/`business_id` absent, opt-in table absent, composite key on `org_businesses(id, organization_id)` present.
- Note: the file header says "Never execute on the project backend during HOLD … disposable laboratory", and AGENTS.md says hold-stage SQL runs only on loopback PostgreSQL. Applied under the owner's explicit staging-only approval; the AGENTS.md rule is updated to record this exception.

## 2. Candidate schema inventory (after)
| Item | Before | After |
|---|---|---|
| Public tables | 58 | 59 (+automation_workflow_opt_ins) |
| Public functions | 59 | 69 (+10 p56_*) |
| RLS policies | 82 | 83 (+opted_in_workflows) |
| New columns | — | automation_deliveries.held (NOT NULL DEFAULT false), hold_reason; automation_idempotency_keys.business_id |
| New triggers | — | p56_delivery_scope, p56_run_scope, p56_control_drain (all enabled) |
| Drizzle history rows | 1 | 2 |
| dispatch_mode | legacy | legacy |
| Managed HTTP schedules | 0 | 0 |
| automation_deliveries rows | 0 | 0 |

## 3. RLS and permission audit
- SECURITY DEFINER + `search_path=public`: p56_claim, expire, finish, inbound, cleanup, hold_unknown, native — EXECUTE only postgres + service_role, and each also checks `auth.role()='service_role'` internally.
- p56_recover: EXECUTE authenticated (by design), revoked anon; checks platform admin or org owner/admin twice under row locks.
- p56_scope_guard / p56_control_guard: trigger functions, not SECURITY DEFINER; PUBLIC EXECUTE is default but trigger functions cannot be invoked as RPCs.
- Live probes as signed-out caller: p56_claim, p56_expire, p56_cleanup, p56_recover → `42501 permission denied`; handle_new_user not exposed as RPC.
- **Finding:** automation_workflow_opt_ins has table privileges for anon and authenticated (SELECT/INSERT…, inherited from schema default privileges, beyond the file's `GRANT SELECT TO authenticated`). RLS is enabled with a single SELECT policy, so anon read returned `[]` and writes are denied by RLS — protection rests on RLS alone. Recommend an explicit REVOKE in a future candidate migration; not changed here.
- Advisor (performance only): two unindexed foreign keys on opt-ins; policy uses `auth.uid()` without `(select …)`.

## 4. Runtime and idempotency tests — NOT EXECUTED
All claim/lease/finish/expire/inbound functions require a `service_role` caller. The sandbox database role cannot assume it (`permission denied for schema auth`), and no service-role test harness exists in the app. Atomic claiming, lease expiry, fenced completion, retry, and idempotency were therefore **not verified in staging**. Their only existing evidence remains the loopback laboratory results (`docs/automation/hold-test-results.txt`). Options: (a) approved, staging-only server-side test harness using the service-role client; (b) accept loopback evidence for these semantics.

## 5. Sign-up functional test — BLOCKED
Synthetic sign-ups with `@example.com` were rejected by the auth service ("placeholder or reserved domains cannot receive email"). No account was created: auth.users = 0, profiles = 0. Requires real test mailboxes controlled by the owner (e.g. plus-addresses). Duplicate handling, profile-exactly-once and cleanup procedure are untested.

## 6. Synthetic account inventory
None created.

## 7. Isolation re-check
- I1 PASS: staging ref `ycfgrzuiyebmnwksnekl` ≠ production `zllqqspntmqamzmsxzke`.
- I3 PASS: n8n credentials/workflows 0; secrets limited to staging CRON_SECRET, managed FIRECRAWL_API_KEY, LOVABLE_*.
- No schedules, no sender, dispatch legacy, no outbound webhooks.

## 8. Production fingerprint comparison
Not re-measured: this project has no read access to the production database. No production write was attempted at any point; only the read-only repository snapshot was read. A production read-only checkpoint (`p56-readonly-checkpoint.sql`) run by the owner would confirm.

## 9. Credits
15.67 remaining at stage start (down from 21.07 at last report; daily allowance exhausted). Final figure in the chat summary.

## 10. Limitations and risks
- Runtime semantics unverified in hosted staging (§4).
- Sign-up trigger behaviour unverified (§5).
- Opt-in table relies on RLS only (§3).
- Staging Drizzle numbering differs from production.

## Addendum — Sign-up functional test (owner-supplied mailbox)
- Genuine sign-up through the public auth endpoint with `onomep56owner@securecloudweb.net` → HTTP 200, user `99b20fd4-abc1-4391-8547-02144c89588d`, email unconfirmed.
- Trigger result: exactly 1 profile row for that user (`full_name` = "P56 Synthetic Owner"); auth.users = 1, profiles = 1.
- Side effects: user_roles 0, organization memberships 0 — the trigger grants no roles.
- Duplicate: an immediate repeat was rate-limited (429). A repeat after 60 s returned the same user ID; counts stayed at 1 user / 1 profile. No duplicate profile.
- Privilege: `handle_new_user()` EXECUTE is false for anon and authenticated; not reachable as an RPC.
- Staging-only: the account exists only in `ycfgrzuiyebmnwksnekl`.
- Synthetic account inventory: 1 (owner tier candidate, unconfirmed, no organisation yet). Member, cross-org and platform-admin tiers not yet created.
- Cleanup procedure (not yet run): delete the user through the backend's user management (Cloud → Users); `profiles` cascades. Never edit auth rows by SQL.
- Two emails were sent to the owner's inbox (confirmation + resend).

## Addendum — staging-only test harness run (2026-12-02)

Harness: `scripts/p56-staging/harness.js` (manual only; not an app endpoint). Guards: explicit opt-in equal to the staging ref, pinned staging host, project id check, staging-only marker account must exist, all non-staging network refused, synthetic fixtures under a per-run prefix, cleanup in a `finally` block. Dispatch mode was never changed; no sender, schedule, n8n or receiver was invoked. Raw output: `docs/evidence/p56-staging-harness-run.txt`.

Result: **28 pass, 1 fail.**

Passed in staging: 600-second lease on claim; wrong/repeated lease token rejected (`stale`); completion; 20 racing claimers over 10 deliveries → each claimed exactly once; 7 failures retry then attempt 8 dead-letters; attempt history 1..8 append-only (update refused); alerts at attempt 3 and on dead; dead and held rows not reclaimed; expired lease (simulated by moving `locked_until` on a synthetic row) held as `outcome_unknown` and late success not accepted; scope guard rejects cross-org, cross-business and un-opted platform deliveries, accepts exact opt-in only; viewer and wrong-business recovery refused; held recovery requires evidence; replay requested once; dead replay under 10 concurrent claimers claimed once and appended attempt 9 as `replay`; inbound returns 503 `canonical_inactive` while legacy; anon refused on service functions; dispatch mode legacy before and after.

**FAIL — security defect in candidate `p56_recover`:** an authenticated user with no membership in organisation A (here, the owner of organisation B) can resolve/dismiss/replay an A delivery by passing A's id. Cause: `NOT (has_role(...) OR p2_role(p_org) IN ('owner','admin'))` evaluates to NULL when `p2_role` returns NULL, and `IF NULL` does not raise. The lab test missed it because its outsider passed their own organisation. Production is not affected (candidate not installed there); no other database function uses the pattern. Proposed fix (not applied, needs approval): wrap in `coalesce(..., false)` in both checks and add this exact case to the lab and staging tests.

Not tested in staging: inbound idempotency/concurrency/rollback (requires switching staging to canonical — not approved); real wall-clock lease expiry; signed HTTP sender/receiver.

After cleanup: auth users 1, profiles 1 (original unconfirmed account untouched), organisations/businesses/events/deliveries/attempts/workflows/audit/alerts all 0, dispatch mode legacy.

Acceptance: **NOT ACCEPTED** — one security failure open. Production stays on legacy dispatch; cutover ON HOLD.

## Addendum — security fix and candidate run (run p56hmx6c6w5w, 2026-12-02)

Result: 48 pass, 1 fail. Raw output: `docs/evidence/p56-staging-security-candidate-run.txt`.

- Fail-closed `p56_recover` fix: all 7 recovery regressions pass in staging.
- Signed sender/receiver (staging-only key, loopback receiver): pass.
- Real wall-clock 600 s lease: expired to held/outcome_unknown; late success rejected.
- Candidate dispatch: duplicate replay, 409 conflict, 20 concurrent duplicates → one task: pass.
- FAIL "rollback": the test used priority 99 to force a failure, but staging `org_tasks` has no priority CHECK constraint, so the request succeeded (tasks 1, keys 1). No failure was induced; atomic rollback is therefore UNVERIFIED, not disproven. The test needs a genuine failure trigger (e.g. invalid status, which violates `tasks_supported_status`).
- Legacy restored (and re-asserted in finally); all synthetic records removed; original unconfirmed account preserved.

## Addendum — corrected rollback regression (run p56rmx6dpk1j, 2026-12-02)

Scope: only the rollback check; the earlier 48 passing checks and their evidence (`docs/evidence/p56-staging-security-candidate-run.txt`) are kept unchanged and were not re-run. Script: `scripts/p56-staging/rollback.js` (manual only, same guards: staging opt-in, pinned host, project id, marker account, network restricted to staging). Raw output: `docs/evidence/p56-staging-rollback-run.txt`.

Corrected test: the failure is induced by `tasks.update` with `status: "not_a_status"` (plus a changed title and priority in the same request to detect partial writes). `tasks.create` cannot carry a status (it always writes `pending`), so the update path is the genuine trigger. The database rejected it with 23514 `tasks_supported_status`.

Result: **18 pass, 0 fail.**

| Check | Result |
|---|---|
| Staging ref, host and marker account verified; dispatch legacy; 0 n8n workflows/credentials before | PASS |
| Temporary candidate dispatch | PASS |
| Invalid status request fails (23514) | PASS |
| Task unchanged (title, priority, status, updated_at identical) | PASS |
| No idempotency record for the failed key | PASS |
| Counts unchanged: tasks 1, keys 1, automation_events 0, deliveries 0, attempts 0, n8n_events 1, executions 0, opportunities 0 (before = after) | PASS |
| Same key + same invalid payload re-evaluated, fails again, no key | PASS |
| 20 concurrent invalid duplicates: all 20 fail, no effects | PASS |
| Same key + corrected payload: 20 concurrent → one applied, 19 replayed, one completed key, task updated once, no new task | PASS |
| After success, original payload under the same key → 409 conflict | PASS |
| Legacy restored immediately; finally-block restoration; independent re-read legacy | PASS |
| Cleanup: all synthetic tables 0; only the original unconfirmed account remains | PASS |

Failure semantics confirmed: a failed request commits nothing, so the key stays free and is retried fresh; once a request succeeds the key is bound to that payload.

Note: the old priority-99 check in `harness.js` is superseded by this script and should not be counted. `automation_control.updated_at` is not touched by updates (no timestamp trigger), so `updated_reason` is the reliable audit field.

Final state: dispatch mode **legacy**. No schedule, n8n, sender or webhook used. Production untouched. P5.6 NOT ACCEPTED; cutover ON HOLD.
