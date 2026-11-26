# P1 — Reliability and data integrity

## Outcome

Make the existing Morning Brief, Scout, and Social flows repeatable and safe under concurrent requests, without simulations or unrelated product expansion. Preserve P0 private authentication, onboarding checks, safe errors, and pause enforcement.

## 1. Reproducible scheduling

- Keep the existing active managed schedule `generate-morning-briefs-private`, targeting `/api/public/hooks/generate-briefs` every 15 minutes with body `{}`. The legacy schedule is inactive.
- Add a version-controlled schedule specification and exact setup, inspection, replacement, and removal instructions. Fresh Lovable Cloud setup applies schema migrations and then recreates the schedule through the managed scheduling tools, checking the name/target first to avoid duplicate jobs.
- **Adjustment to the uploaded brief:** Do not add HTTP `cron.schedule` / `pg_net` SQL or private credentials to a migration. Managed HTTP scheduling owns credential provisioning and rotation; SQL-only recreation of that managed callback is not supported. Explicitly record this deviation in P1 acceptance rather than claim that migrations alone recreate the schedule.
- Preserve the current cadence: 96 checks/day, up to 15 minutes between checks during the configured wake hour. Document the recurring Cloud-cost tradeoff; do not add another polling job.

## 2. One brief per business date

- Derive the prompt date, cron lookup date, and stored `brief_date` from the same captured instant and configured user timezone. Invalid timezone configuration fails visibly rather than silently falling back to UTC. Handle midnight and daylight-saving boundaries.
- Retain the existing unique `(user_id, brief_date)` constraint. Do not rewrite historical brief dates or delete historical records.
- Add atomic database execution claims scoped to business/date, with bounded leases and ownership tokens. Concurrent manual/cron calls reuse the existing ready brief or report an in-flight run instead of starting duplicate work.
- Persist the brief and generated child records in a single database transaction guarded by the current claim and agent policy. Failed runs can be retried; expired workers cannot overwrite a newer run.
- Regeneration updates the existing daily brief rather than adding another one. Preserve manually managed child records; avoid blanket opportunity/task deletion.

## 3. Scout and Social cooldowns — confirmation required

- Lovable Cloud has no standard rate-limiting primitive. Implement a custom database-backed solution only after the separate cooldown confirmation; otherwise record this criterion as blocked.
- Default policy: one Scout execution per business per 15 minutes, and independently one Social Sweep per business per 15 minutes. Store policy separately from execution state so later subscription plans can change it without redesigning the mechanism.
- Claim atomically before provider work, using database time. Browser writes cannot reset claims or alter policy. Apply the same Scout gate to standalone and brief-triggered execution; a brief can reuse previously saved Scout signals during its cooldown.
- Check pauses/configuration before claiming. Once provider work starts, failed attempts consume the cooldown to prevent repeated costly retries. Keep reply regeneration outside the sweep policy specified in this phase.
- Return HTTP 429 plus `Retry-After` and safe serialized retry timing. Handle the non-success response through the normal application call path; show a countdown on Opportunities and Social Inbox, and recover timing after reload from server state.

## 4. Opportunity integrity

- Use the existing business as the ownership boundary, not a new organisation/membership system. Add and backfill `business_id`, canonical source identity, discovery time, and last-seen time where derivable.
- Normalize source URLs conservatively: remove fragments and known tracking parameters, sort remaining query parameters, and retain semantically meaningful path/query differences.
- Deduplicate by business and canonical source across standalone Scout and brief runs. For proposals without a source URL, use an explicit stable proposal identity rather than pretending they are sourced findings.
- Update unreviewed findings safely and refresh last-seen timestamps. Preserve reviewed status, edited content, standalone findings, and historical rows. Legacy collisions remain preserved and are excluded from future canonical insertion rather than indiscriminately deleted.
- Avoid returning old findings as newly discovered; display discovery/last-seen information where relevant.

## 5. Task status integrity

- Support exactly `pending`, `in_progress`, `blocked`, `done`, and `archived` in shared validation, database constraints, task editing, and status transitions.
- Preserve existing pending/done records. Preflight legacy values before validating the constraint; report unexpected values rather than silently rewriting them.
- Keep quick completion/reopening and provide explicit selection of all five states, with visible status and standard design-system controls.

## Technical implementation

- Use additive schema migrations through the migration tool, with explicit grants, RLS, and ownership-checked database functions. Keep cooldown policies/claim writes inaccessible to ordinary client CRUD; authenticate every callable claim/persistence function and verify business ownership.
- Server-only helpers own database claims and transactional persistence; existing authenticated server-function wrappers retain bearer attachment. Cron verifies private credentials before privileged imports.
- Add small client-safe date, source-identity, and status helpers, plus a focused countdown control shared by the two affected pages. Retain the existing design and unique page metadata.
- Record introduced structural rules in `AGENTS.md`. Include forward migration, schedule setup, and non-destructive rollback instructions, distinguishing implemented rollback from untested recovery procedures.

## Verification and acceptance

- Run existing P0 tests and new concrete rule tests: 900-second independent cooldowns, URL normalization, all five statuses, and timezone/daylight-saving date boundaries.
- Exercise concurrent database claims and daily persistence against the real database; assert only one claimant and one daily brief. Test claim expiry, failure retry, ownership isolation, reviewed-finding preservation, and invalid task-status rejection.
- Verify signed-in UI flows: create/edit/read back task states, real execution attempt, blocked retry and countdown, brief reuse/regeneration, and deduplicated opportunity readback. Provider isolation tests remain explicitly separate from successful live provider delivery.
- Add `docs/phase1-report.md` and update the acceptance register with files changed, migrations applied, tests run, failed tests, blocked checks, unresolved risks, and explicit acceptance results.
- Do not claim fresh-database, hosted delivery, or production acceptance without observing those outcomes. P0's hosted-delivery gate remains open until the app is published and verified.

## Out of scope

P2–P7, billing-plan enforcement, multi-tenant memberships, additional agent runtimes, notifications, and unrelated visual redesign.
