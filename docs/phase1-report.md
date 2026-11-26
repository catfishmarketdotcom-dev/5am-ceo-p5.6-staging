# P1 — Reliability and data integrity: acceptance report

Date: November 21, 2026 (UTC).
Scope: Existing Morning Brief, Scout, Social, and task reliability. No billing or organisation tenancy.
Evidence version: P1 implementation changes in this repository, assessed before the closing P1 commit; migrations 0000–0003 applied to the project database.

## Explicit acceptance decision

**CONDITIONAL.** Core concurrent claims, atomic persistence, cooldown enforcement, source deduplication and task validation passed. The UI is not evidence of complete live-provider success. Successful live Scout classification and Morning Brief generation were **not verified**: Scout showed an AI analysis failure and the brief UI continued to show a labelled isolation-test brief; a narrow read confirmed no saved real brief for November 21. No production-readiness claim is made.

Remaining gates: live AI output saved and read back; fresh database plus managed schedule recreation; elapsed-time lease/cooldown expiry; permitted administrator override; hosted callback delivery after publishing.

## Acceptance criteria

| Criterion | Result | Evidence | Remaining gate |
|---|---|---|---|
| One daily brief under concurrent requests | PASS | Six real database claims: one winner, five in-flight; two commits: one winner; one brief/task persisted | Live AI flow separate |
| Date strategy and timezone boundaries | PASS | UTC midnight, UTC-negative/positive dates, DST tests; shared prompt/cron/storage clock | Hosted wake window |
| Cooldown cannot be concurrently bypassed | PASS | Six Scout claims: one winner; 900-second duration; independent business/Social slots | Real elapsed expiry |
| Failed starts retain cooldown | PASS | Recorded failed completion, next reservation blocked; real Scout failure left disabled countdown | None for recorded rule |
| HTTP 429 and retry timing | PASS | Signed-in normal Scout RPC returned 429, Retry-After 742 seconds, safe RATE_LIMITED outcome | None in preview scope |
| Task statuses consistently validated | PASS | Five database transitions; unsupported value returns 23514; UI reload retains Blocked | None |
| Source duplicates and reviewed records | PASS | Six concurrent saves inserted one canonical finding; reviewed title/summary/score/status preserved | Extended legacy URL variants |
| Transactional brief rollback and preservation | PASS | Invalid child rejects whole brief; regeneration preserves edited done task and brief ID | Lease time passage |
| Fresh database recreates schedule | NOT VERIFIED | Version-controlled spec and operations steps; existing managed schedule inspected | Fresh environment test |
| Admin override security | PASS, rejection only | Non-admin database call returns 42501; wrapper also checks protected roles | Permitted-admin session test |
| Hosted delivery | NOT VERIFIED | App not published during this phase | Publish and observe scheduled brief |

## Migrations added

All applied through the migration tool; none creates an HTTP schedule or stores credentials.

- `drizzle/migrations/0000_p1_brief_claims_opportunity_identity_task_integrity.sql` — daily leases, transaction commit, finding identity/backfills, five-state constraint, preservation triggers.
- `drizzle/migrations/0001_p1_reusable_agent_execution_control.sql` — limits/policies/attempts, atomic reservation/completion/admin controls; replaces claim implementation with post-lock database time.
- `drizzle/migrations/0002_p1_claim_validation_and_admin_reset.sql` — strict missing-token/output validation, profile clock validation, reset-only admin semantics.
- `drizzle/migrations/0003_p1_authenticated_role_lookup.sql` — restores authenticated execution permission on the existing protected role helper.

## Hosted configuration changes

No schedule changes, new secrets, or publishing. The existing private schedule remains active; legacy schedule remains inactive. Migration tooling generated Drizzle configuration, journal/snapshots, dependencies, and database types. A temporary real app owner was used for signed-in/database verification.

## Tests run

| Test/check | Command/procedure | Environment | Result |
|---|---|---|---|
| P0 + P1 pure rules | `bun test ./src/lib/phase0.test.js ./src/lib/phase1.test.js` | Provider-isolated unit | 26 PASS, 76 assertions, zero final failures |
| Live database integrity | `bun test ./src/lib/phase1.integration.test.js` | Real database, temporary owner | 9 PASS, 47 assertions, zero final failures |
| Task UI | Create task; select all five statuses; reload | Signed-in preview | PASS, Blocked read back |
| Execution UI/HTTP | Real Scout/Social starts; reload; normal compiled RPC retry | Signed-in preview | PASS, disabled countdown/last-start; 429 and Retry-After |
| Social result | Actual sweep with saved keyword | Signed-in preview | Genuine no-results outcome, no fabricated mentions |
| Live Scout AI | Actual Firecrawl/AI attempt | Signed-in preview | AI analysis failed safely; no fabricated findings |
| Live brief | Regenerate via UI; inspect/read today's database row | Signed-in preview | No saved real brief observed; NOT VERIFIED |
| Mobile tasks | 390×844 viewport | Preview | No page horizontal overflow after shell correction; task row wrap corrected |
| Compilation | Automatic harness output | Preview | Latest inspected entry: build OK |

## Failed tests and corrective work

- Initial cooldown migration failed parsing a reserved `current_time` assignment. Tool rolled back the entire attempt; corrected `v_now` migration applied.
- Initial live permissions assertion expected 42501 for a denied table UPDATE; actual result was a zero-row no-op. Replaced it with before/after deadline equality, which passed and checks the real security rule.
- Repeated live test used a previously completed day and returned reused rather than claimed. Test now uses independent dates; final run passed.
- Settings initially failed because the existing `has_role` helper lacked authenticated EXECUTE. Forward grant migration fixed it; signed-in Settings loaded.
- Type errors during integration (misplaced identity filter, nullable admin argument and generic inference) corrected; automatic compilation passed.
- Browser selectors initially hit duplicate test rows and premature page-load state. Narrowed selectors and waited for page readiness. An early script printed a real-brief success claim based only on a Regenerate button; screenshot/readback disproved it. This report explicitly does **not** count that as success.
- Retry-After initially absent despite 429; shared middleware now preserves it, and normal RPC transport confirmed both.
- Mobile shell initially overflowed; compact navigation and min-width grid corrected the page overflow. Final task wrap change addresses cramped text.
- Live Scout classification failure and unsuccessful observed brief persistence remain unresolved, not passed tests.

## Unrun, blocked, or unverified checks

- Fresh base-schema/P1 migration replay and schedule creation in an empty environment.
- Real 15-minute cooldown expiry and daily-lease expiry/replacement (release/stale-token checks passed, but elapsed expiry was not tested).
- Successful administrator policy change/reset and its UI: no authorised admin session was supplied; non-admin denial verified.
- Cross-user read isolation using two separately authenticated owners; forged-user/business reservations and protected timing writes were tested.
- Production callback duration/retries and overnight delivery.

## Unresolved risks

- Live AI structured-output compatibility needs follow-up; successful source classification and generated brief readback must precede full acceptance.
- Database pause synchronization uses a SHARE lock on agent settings during short persistence/reservation transactions; this briefly blocks settings writes across users and should be refined for scale.
- Active providers are not cancelled at cooldown override or lease expiry. An authorised override can deliberately permit overlapping work; use sparingly with an audit reason.
- URL normalization covers host case/default ports, fragments, tracking parameters and query sorting. Exotic encoding, redirects, and equivalent trailing-slash variants are not merged; legacy rows without a known URL use title-based proposal identities, not fabricated sources.
- Historical rows remain intact; legacy duplicates marked noncanonical are omitted from normal opportunity listings, not deleted. Opportunities currently list owner-wide findings across their businesses; independent business reservations remain isolated.
- Atomic brief persistence covers its brief/child/log writes, but Scout provider completion logging precedes the standalone opportunity save. A later save failure may be logged as provider success; cooldown still holds.
- Claims expire after 15 minutes; hosted request duration limits may be shorter. No queue/cancellation runtime or polling recovery was added.
- Temporary verification rows may remain orphaned after test-user cleanup; new application tables intentionally have no auth-schema foreign keys. They are not visible to other owners and are explicitly test-labelled.

## Out of scope and deviation

Organisation tenancy, billing/subscription quotas, independent remaining-agent runtimes, notifications and P2–P7. HTTP `cron.schedule`/`pg_net` SQL was replaced by the approved managed schedule specification and recreation procedure because the integration owns private credentials. See [operations and rollback guidance](phase1-operations.md).

## Files changed

The closing inventory below includes application changes, tests, operational documentation, and migration-generated artifacts.
- `.lovable/plan/p1-reliability-and-data-integrity-2026-11-21.md` — Archived approved P1 plan.
- `AGENTS.md` — Schedule specification, architecture rules, or acceptance task tracking.
- `bun.lock` — Migration-tool generated dependency/configuration update.
- `config/morning-brief-schedule.json` — Schedule specification, architecture rules, or acceptance task tracking.
- `docs/phase-acceptance.md` — Acceptance evidence or operating/recovery guidance.
- `docs/phase1-operations.md` — Acceptance evidence or operating/recovery guidance.
- `docs/phase1-report.md` — Acceptance evidence or operating/recovery guidance.
- `drizzle.config.ts` — Migration-tool generated dependency/configuration update.
- `drizzle/migrations/0000_p1_brief_claims_opportunity_identity_task_integrity.sql` — Version-controlled migration/setup artifact.
- `drizzle/migrations/0001_p1_reusable_agent_execution_control.sql` — Version-controlled migration/setup artifact.
- `drizzle/migrations/0002_p1_claim_validation_and_admin_reset.sql` — Version-controlled migration/setup artifact.
- `drizzle/migrations/0003_p1_authenticated_role_lookup.sql` — Version-controlled migration/setup artifact.
- `drizzle/migrations/meta/0000_snapshot.json` — Generated schema metadata/types.
- `drizzle/migrations/meta/0001_snapshot.json` — Generated schema metadata/types.
- `drizzle/migrations/meta/0002_snapshot.json` — Generated schema metadata/types.
- `drizzle/migrations/meta/0003_snapshot.json` — Generated schema metadata/types.
- `drizzle/migrations/meta/_journal.json` — Generated schema metadata/types.
- `drizzle/schema.ts` — Version-controlled migration/setup artifact.
- `package.json` — Migration-tool generated dependency/configuration update.
- `roadmap.md` — Schedule specification, architecture rules, or acceptance task tracking.
- `src/components/dashboard-shell.tsx` — Cooldown/admin controls or mobile layout correction.
- `src/components/execution-admin.tsx` — Cooldown/admin controls or mobile layout correction.
- `src/components/execution-status.tsx` — Cooldown/admin controls or mobile layout correction.
- `src/integrations/supabase/types.ts` — Generated schema metadata/types.
- `src/lib/briefs.functions.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/briefs.server.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/execution-control.functions.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/execution-control.server.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/execution.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/phase0.test.js` — Automated rule/isolation verification.
- `src/lib/phase1.integration.test.js` — Automated rule/isolation verification.
- `src/lib/phase1.test.js` — Automated rule/isolation verification.
- `src/lib/queries.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/reliability.server.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/reliability.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/scout.functions.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/scout.server.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/social.functions.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/lib/social.server.ts` — Shared reliability, controlled execution, persistence, or query integration.
- `src/routes/_authenticated/dashboard.briefing.tsx` — Execution feedback, validated statuses, or shared clock integration.
- `src/routes/_authenticated/dashboard.inbox.tsx` — Execution feedback, validated statuses, or shared clock integration.
- `src/routes/_authenticated/dashboard.index.tsx` — Execution feedback, validated statuses, or shared clock integration.
- `src/routes/_authenticated/dashboard.opportunities.tsx` — Execution feedback, validated statuses, or shared clock integration.
- `src/routes/_authenticated/dashboard.settings.tsx` — Execution feedback, validated statuses, or shared clock integration.
- `src/routes/_authenticated/dashboard.tasks.tsx` — Execution feedback, validated statuses, or shared clock integration.
- `src/routes/api/public/hooks/generate-briefs.ts` — Execution feedback, validated statuses, or shared clock integration.
- `src/start.ts` — Schedule specification, architecture rules, or acceptance task tracking.
