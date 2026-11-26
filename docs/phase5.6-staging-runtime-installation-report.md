# P5.6 staging runtime installation — Option B pre-reset check: STOPPED before reset

**Date:** 26 November 2026 UTC. **Staging:** `ycfgrzuiyebmnwksnekl`. **Production:** `zllqqspntmqamzmsxzke` (not contacted; read-only repo snapshot only).
**Decision:** HOLD. P5.6 NOT ACCEPTED. Production on legacy dispatch. Cutover ON HOLD.

## Outcome
Pre-reset safeguards 1–4 completed (read-only). **No reset, no migration, no runtime SQL applied.** Stopped because the replay scope approved ("0000–0016 from empty") is not executable as written:

**Migration 0000 does not start from empty.** Its first statements `ALTER TABLE public.opportunities`, `public.tasks`, `public.briefs` and reference `public.businesses`/`agent_settings`. Those tables come from **five earlier baseline files** in production `supabase/migrations/` (not in staging):

| Baseline file | Creates |
|---|---|
| 20260617005427 | `app_role` enum; profiles, user_roles, businesses, briefs, opportunities, tasks, agent_logs; `has_role`, `handle_new_user`, `update_updated_at_column`; 8 policies; 5 update triggers; **`on_auth_user_created` trigger on `auth.users`** |
| 20260617005436 | small change (187 B) |
| 20260618121116 | small change (124 B) |
| 20260619084754 | agent_settings + policy + trigger |
| 20260713132925 | mentions, monitor_keywords + policies + trigger |

Replaying 0000 on an empty `public` would fail on its first ALTER. A clean replay must be **baseline (5 files) → 0000–0016**, and the baseline creates an app-owned trigger on the managed `auth.users` table. Both are outside the approved scope, so per instruction I stopped.

## Safeguard results
1. **Zero rows:** all 59 public tables = 0 rows (re-verified). `auth.users` = 0, storage buckets = 0, `drizzle.__drizzle_migrations` = 0.
2. **Inventory (public):** 59 tables (incl. 1 view-like directory object: `automation_platform_workflow_directory` view), 59 functions, 1 enum (`app_role`), 144 indexes, 82 policies, 53 user triggers on 27 tables. Full trigger/function/policy lists captured during this stage.
3. **Ownership:** Application-owned = everything in `public` above. Managed (untouched) = schemas `auth, storage, realtime, vault, graphql, graphql_public, extensions, pgbouncer, net, cron`; extensions `pg_cron, pg_net, pg_stat_statements, pgcrypto, plpgsql, supabase_vault, uuid-ossp`. `drizzle` schema = migration-tool owned. No app trigger currently exists on `auth.users` in staging (the remix did not copy `on_auth_user_created`).
4. **Proposed reset scope (not executed):** drop the 59 public tables, 1 view, 59 public functions, `app_role` enum. No managed schema, extension, auth, storage, secret or project identity change.
5. Preservation confirmed by scope: auth, storage, extensions, project identity, staging secrets.

## Decisions needed
- **B1 (recommended):** approve replay of the five baseline files, then 0000–0016, byte-for-byte; accept that baseline recreates `on_auth_user_created` on `auth.users` (app-owned Lovable-permitted signup trigger).
- **B2:** same, but omit the auth trigger (deviates from production; signup would not create profiles).
- Note: the reset itself uses DROP statements, which pause for a yes/no approval card in this project.

## I1 / I3
I1 PASS (staging bound to `ycfgrzuiyebmnwksnekl`). I3 PASS by construction (no production access; no writes anywhere).

## Credits
Read-only queries and chat only; no Cloud resources added.
