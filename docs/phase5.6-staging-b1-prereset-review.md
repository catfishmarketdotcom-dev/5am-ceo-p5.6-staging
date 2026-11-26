# P5.6 Staging — B1 Pre-Reset Review

Status: **REVIEW COMPLETE — RESET NOT AUTHORISED.** No tables dropped, no migrations executed, no runtime installed, production untouched.
Staging backend: `ycfgrzuiyebmnwksnekl`. Production backend: `zllqqspntmqamzmsxzke` (read-only snapshot used as source).

## 1. Ordered migration manifest (22 files)
Authoritative source: production project "5AM Executive" (b0353b5b…) repository snapshot. The snapshot has no git metadata, so provenance is the platform project checkout, not a commit hash. Staging holds none of these files today.

| # | File | SHA-256 |
|---|------|---------|
| S1 | supabase/migrations/20260617005427_e2f117da-….sql — helpers, app_role, user_roles, has_role, profiles, sign-up trigger, businesses, briefs, opportunities, tasks, agent_logs | 568b5489…8a08b122 |
| S2 | 20260617005436_27bb8cb5-….sql — REVOKE EXECUTE on has_role, handle_new_user | 12c9b4ed…0b279126 |
| S3 | 20260618121116_95ad45c7-….sql — pg_cron, pg_net extensions | 46c66457…74ec4976 |
| S4 | 20260619084754_001161dc-….sql — agent_settings | a4884502…f7d |
| S5 | 20260713132925_f3abf538-….sql — monitor_keywords, mentions | f2d4980d…f1533 |
| D00–D16 | drizzle/migrations/0000…0016 (journal order) | listed in appendix |

Byte-for-byte: files will be copied unmodified from the snapshot and verified by SHA-256 after copy and before execution.

## 2. Dependencies
- S1 creates base tables + `update_updated_at_column`; S4/S5 depend on it.
- D00–D03 alter S1/S4 tables. D04 creates `organizations…` and **dynamically** creates `org_*` copies of 11 legacy tables (`CREATE TABLE … (LIKE …)`) — static scan warnings for D04–D14 about `org_*` are resolved by this.
- D04 iterates `auth.users` (0 users in staging → no-op backfill). D05 reads `auth.users.email` inside `p2_accept_invite` at call time.
- D12 seeds 8 `agent_registry` rows; D14 seeds `automation_control` (legacy dispatcher authoritative) and 4 `automation_retention_policy` rows.
- Result: 47 public tables, 53 functions, 1 enum from the sequence. No object outside the 22 files is required except managed infrastructure (§6).

## 3. Sign-up trigger security review
SQL (S1):
```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, avatar_url)
  VALUES (NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    NEW.raw_user_meta_data->>'avatar_url')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```
- SECURITY DEFINER, owner postgres, `search_path = public` pinned; all references schema-qualified.
- Execute revoked from PUBLIC/anon/authenticated by S2 (staging today: postgres + service_role only).
- Writes only `public.profiles` (id, full_name, avatar_url); never updates/deletes `auth.users`; AFTER INSERT, returns NEW; ON CONFLICT DO NOTHING makes it idempotent.
- Metadata is user-supplied but lands only in the user's own profile display fields; no role or privilege is derived from it (roles live in `user_roles`, admin-managed).
- Failure risk: an exception would block sign-up; only plausible cause is a missing `profiles` table, which S1 creates first.
- **Finding:** staging currently has the function but **no `on_auth_user_created` trigger** (count 0) — the remix copy dropped it. B1 restores it.
Verdict: performs only application-owned profile provisioning. Acceptable.

## 4. Exact reset scope
Drop: all application objects in `public` (59 tables incl. 12 non-sequence leftovers such as p56-era copies, 59 functions, triggers, policies, enum `app_role`), and `drizzle.__drizzle_migrations` (0 rows).
Preserve: `auth`, `storage`, `realtime`, `vault`, `extensions` schemas and roles; the `public` schema itself and its default grants; secrets (CRON_SECRET, FIRECRAWL_API_KEY, LOVABLE_*); Firecrawl link; zero schedules.
Data loss: none (all 59 tables 0 rows, auth.users 0, buckets 0).
Method needing your confirmation: the platform migration tool runs Drizzle files only and gates DROP statements behind an approval prompt; S1–S5 will be applied through it verbatim as the first entries, then D00–D16 — or, if the tool cannot accept them verbatim, I stop and report rather than edit them.

## 5. Expected result
47 sequence tables (+ none extra), 53 functions, enum `app_role`, trigger `on_auth_user_created` restored, pg_cron/pg_net present (no jobs). Seed rows: agent_registry 8, automation_control 1 (legacy authoritative), automation_retention_policy 4. All other tables 0.

## 6. Managed dependencies
`auth.users`/`auth.uid()` (FKs, trigger, RLS), `extensions` schema (gen_random_uuid, pg_cron, pg_net), roles anon/authenticated/service_role. All untouched by the reset.

## 7. Rollback / recovery
Pre-reset state is a zero-row schema copy; recovery = re-run the 22-file sequence (the reset target itself) or recreate staging (Option C). A failed migration rolls back its own transaction; on any failure I stop, record the failing file/statement, and modify nothing. Production is unaffected under every path.

State: production on legacy dispatch; P5.6 NOT ACCEPTED; cutover ON HOLD.

## Appendix — Drizzle SHA-256
0000 169d8871… · 0001 6f0b565c… · 0002 ef9aafc0… · 0003 16d20394… · 0004 84edb732… · 0005 2326a07b… · 0006 b4f0fde1… · 0007 b4c91b4e… · 0008 581dfe72… · 0009 5d7e6a31… · 0010 da0af0ed… · 0011 9c7dc1b3… · 0012 b629b663… · 0013 9a0e1985… · 0014 6cd4c508… · 0015 8f96f592… · 0016 150205c7…
