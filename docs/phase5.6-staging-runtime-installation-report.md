# P5.6 staging runtime installation — STOPPED at step 1

**Date:** 26 November 2026 UTC. **Decision:** HOLD cutover. **P5.6 NOT ACCEPTED.** Production remains on legacy dispatch.
**Staging backend:** ref `ycfgrzuiyebmnwksnekl` (production `zllqqspntmqamzmsxzke` was not contacted).

## Result: stopped before any change, per the "stop and report on migration failure" rule

Step 1 ("replay migrations 0001–0016 from an empty staging database") cannot be performed as approved:

1. **The staging database is not empty.** The remix copied the schema (no rows): 59 public tables, 59 functions, 144 indexes, 82 RLS policies and 27 tables with user triggers, including P5.6 tables from 0014–0016 and the three `p56_*` helper triggers.
2. **No migration history exists.** `drizzle.__drizzle_migrations` has 0 rows; the staging repository has an empty journal and **no migration SQL files** (`drizzle/migrations/` holds only an empty `_journal.json`). The 0000–0016 files exist only in the production project's repository.
3. **Seed data written by migrations is absent:** `automation_control` has 0 rows (no `dispatch_mode`) and `agent_registry` has 0 rows. So the copied schema is structure-only and not equivalent to a migrated database. The candidate runtime's `p56_control_guard` / claimer logic depends on `automation_control`.

A clean replay would require dropping the whole copied public schema (destructive) or replaying 0000–0016 on top of existing objects (fails on the first `CREATE TABLE`). Both are improvised destructive or failing fixes and were not attempted. Consequently steps 2–7 (runtime install, audit, synthetic seed) were not started.

## What was done (read-only only)

| Item | Result |
|---|---|
| Migrations applied | none |
| `p56-runtime.sql` applied | no |
| Synthetic seed | not created |
| Schedules | 0 (unchanged) |
| Sender / webhooks / n8n | none activated or contacted |
| Files changed | this report only |

## I1 / I3 recheck

| Check | Result |
|---|---|
| I1 — staging ref ≠ production | **PASS** — `.env`, client and tooling bound to `ycfgrzuiyebmnwksnekl` |
| I3 — production unchanged | **PASS (by construction)** — no tool call targeted production; production repo snapshot read-only. A live production fingerprint re-run was not performed from this project. |

## Credit consumption

Workspace balance at stage start: 32.67 credits. This stage used only read-only queries and chat; no Cloud resources were added. Staging Tiny instance remains running (est. ~1.9–2.5 credits/day if continuously active).

## Decisions needed (pick one)

- **A. Import migration files only, mark existing schema as baseline.** Copy 0000–0016 from the production repository into staging (source files only, no data/credentials), record them as already applied, then add the missing seed rows (`automation_control` = `legacy`, `agent_registry`) through data tools. Non-destructive; does not prove a clean replay.
- **B. True clean replay.** Approve dropping the copied staging public schema (staging only, contains zero rows), then replay 0000–0016 via the migration tool. Proves the outstanding clean-replay gap; destructive within staging.
- **C. Fresh staging project** created without schema copy, then replay. Highest isolation, extra setup cost.

## Outstanding risks

- Copied schema may differ from what 0000–0016 produce (no history to prove equivalence).
- `p56-runtime.sql` header states it is not a migration; it must be submitted via the migration tool once approved.
- I2, I4–I8 still unverified.
