# P1 setup and recovery

## Schema setup

Existing base schema is recorded in `supabase/migrations/`; P1 additions are recorded in `drizzle/migrations/`. On an empty environment, apply the base schema first, then all P1 migrations in journal order through the managed migration workflow. Do not run both histories blindly against an already provisioned database. Fresh-environment replay has not been tested in this phase.

P1 adds atomic daily claims, canonical business-owned opportunities, task validation and reusable execution limits. Application execution uses authenticated database functions; ordinary client writes cannot reset limits. Business ownership is authoritative. `organization_id` remains null pending verified organisation tenancy.

## Recreate the morning schedule

`config/morning-brief-schedule.json` is the credential-free specification, not an automatically applied schedule.

1. Deploy the privately authenticated `/api/public/hooks/generate-briefs` callback.
2. Inspect schedules using `supabase--list_http_schedules`.
3. If the managed name and target already match, keep that schedule. Do not create another one.
4. If absent, ensure the integration-generated `authenticateCronRequest` helper is available; repair through `supabase--rebind_secrets` with `credential: "cron_auth"` if needed.
5. Call `supabase--create_http_schedule` with the specification's exact name, schedule, target_path and body.
6. Inspect again and verify active status and the hosted callback outcome.

Managed tools supply private bearer credentials and own their rotation. Never add HTTP `cron.schedule` SQL, public keys, or interpolated private secrets to migrations. This intentionally differs from the uploaded SQL-only schedule request: schema migrations alone cannot recreate a managed HTTP schedule.

The existing managed job is `generate-morning-briefs-private`, every 15 minutes, body `{}`; the old unmanaged job is inactive. This is 96 checks/day, with up to 15 minutes between checks during the configured wake hour and recurring Cloud costs even when no brief is due. No additional polling job was added. Hosting delivery and duration limits remain unverified until publishing.

## Replace, pause, or remove

Inspect first. For a managed replacement, call `supabase--update_http_schedule` with the listed ID and expected name and the complete replacement specification. Never hand-write replacement HTTP SQL. Remove a managed job with `supabase--delete_http_schedule` using the listed ID/name. Pause a listed job with `SELECT cron.alter_job(<listed_id>, active := false);` through the database query tool. Do not copy IDs between environments. Removal does not delete briefs.

## Cooldowns and administration

Each `(business_id, agent_key)` reservation is locked atomically. Absent policy means exactly 900 seconds. Scout and Social are independent; brief-triggered Scout uses the same reservation and reads saved recent signals during cooldown. Missing configuration or paused agents do not start provider work. Started provider failures consume their slot. Owners can read timing/history but cannot alter them through ordinary table writes.

Verified administrators see Execution administration in Settings. Duration changes apply globally to the selected agent for future starts (1–86400 seconds); they do not change existing deadlines. An override resets only the selected business/agent deadline and requires an audit reason. The existing protected role table and `has_role` determine permission in both the server wrapper and database function. An override does not cancel an already running provider request; administrators must avoid overlapping troubleshooting starts.

## Non-destructive rollback

Recovery instructions are not a tested rollback execution:

1. Pause the managed schedule and stop new manual starts.
2. Keep the P1 schema, uniqueness, ownership and status validations. Do not drop tables/columns or delete historical records.
3. Deploy a forward corrective change compatible with P1. Reverting to the old delete-and-reinsert generator is unsafe and may fail canonical uniqueness.
4. If a claim is abandoned, wait for its 15-minute lease or release it using the ownership-checked `p1_release_brief` with its exact token. Expired tokens cannot commit over a replacement run.
5. Use a recorded admin cooldown override only for authorised troubleshooting; do not mutate timing tables directly.
6. If SQL logic needs reversal, apply a new forward migration replacing the affected function, preserving grants and ownership checks. Never edit applied migration history.

## Tests

- `bun test ./src/lib/phase0.test.js ./src/lib/phase1.test.js`
- `bun test ./src/lib/phase1.integration.test.js` — separately, using a freshly minted temporary app owner and configured public connection. Do not run with a real customer account: this creates explicitly labelled isolation records and independent test business dates. Temporary accounts are removed by the verification tooling; associated application records may need owner-scoped cleanup because new tables intentionally do not reference managed auth records.

Integration tests exercise real database concurrency; their synthetic persistence payloads are labelled isolation checks, not application AI output. See the acceptance report for live-provider limitations.