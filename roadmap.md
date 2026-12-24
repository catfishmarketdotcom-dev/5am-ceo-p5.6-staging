# Phase 0 — Security and data integrity

## P5.6 — Staging security fix and candidate verification (current request)
- [ ] Apply approved fail-closed p56_recover checks in candidate source and staging only
- [ ] Add/run lab and staging recovery regressions for both organisations, outsider, viewer, wrong business, platform admin and signed-out callers
- [ ] Record staging target, isolation, signing fixture and legacy configuration before candidate dispatch
- [x] Test inbound duplicates, conflicts, concurrency, replay, rollback and no partial effects in staging
- [ ] Where practical, test real-time lease expiry and a signed loopback staging receiver
- [ ] Restore legacy dispatch; verify sender/schedules disabled, synthetic records removed and original account preserved
- [ ] Update staging report with original 29-test results, new evidence, production isolation and credits; stop without cutover

- [x] Private cron authentication and managed schedule replacement
- [x] Parent dashboard onboarding guard
- [x] Canonical Nova / Iris identity
- [x] Structured Scout / Social errors and visible feedback
- [x] Server-enforced agent pauses and filtered autonomous assignments
- [x] Security tests, changed-file report, and preview verification
- [x] Repository phase acceptance register and closing-report standard for P0–P7
- [ ] Hosted scheduled delivery verification — blocked until the user publishes the hardened app

# P1 — Reliability and data integrity

- [x] Review uploaded requirements against current source, existing uniqueness, and managed schedule
- [x] Version-controlled managed schedule specification and recreation/removal documentation
- [x] Consistent timezone business dates and atomic daily-brief execution/persistence
- [x] Reusable business-scoped Scout/Social cooldowns, HTTP 429, and UI countdown
- [x] Execution attempt logging, configurable agent durations, and permission-checked administrative override
- [x] Stable opportunity deduplication, ownership, and reviewed-finding preservation
- [x] Five validated task statuses and consistent UI transitions
- [x] Migrations, rollback guidance, concurrency/timezone tests, signed-in checks, and P1 acceptance report
- [ ] Successful live Scout classification and Morning Brief generation — live AI attempts did not produce saved results; provider/schema follow-up required
- [ ] Fresh-database recreation, elapsed-time expiry, and permitted admin override verification — requires isolated fresh environment and authorised administrator session

P1 acceptance is CONDITIONAL; see docs/phase1-report.md. Organisation tenancy remains outside P1; cooldown ownership uses the existing business.

# P2 — Organisation-based multi-tenancy

- [x] Inspect live schema, ownership policies, migrations, queries, server functions and dashboard mutations
- [x] Record baseline counts and prepare a non-destructive migration plan
- [x] Review and approve the migration plan
- [x] Add organisations, memberships, invitation controls and organisation ownership; backfill and verify preservation
- [x] Replace user-scoped access with role-checked organisation access, including autonomous execution
- [x] Add validated organisation/business context, switching and organisation/member management
- [x] Run multi-user, two-organisation isolation and role tests plus signed-in end-to-end checks
- [x] Close P2 with changed files, applied migrations, test failures, unresolved risks and explicit acceptance results
- [ ] Fresh baseline/migration replay — requires an isolated empty backend and verified pre-P1 baseline; no second database provisioned
- [ ] Elapsed invitation expiry, organisation suspension, creator-account deletion and simultaneous revocation/save checks — not destructively exercised against shared backend
- [ ] Hosted organisation scheduling and successful live provider output — requires publishing and provider-success follow-up

P2 acceptance is CONDITIONAL. Historical records were preserved; 76 tests passed plus signed-in organisation management and forged-server-call checks. See docs/phase2-report.md for evidence and remaining gates.
## P3 — Multi-business workspace (CONDITIONAL)
- [x] Business ownership, selector, archive, Business Brain, agent context, onboarding fields, isolation tests
- [ ] Run P2 two-account regression (needs second test account)
- [ ] Live AI brief per business
## P4 — Native agent orchestration (CONDITIONAL)
- [x] Registry, execution engine, run history, delegation, agent messages, outbox, orchestrated Morning Brief, observability UI, tests
- [ ] Viewer/member denial against live RPCs (needs a second test account)
- [ ] Live AI brief through the orchestrator (provider success still unverified)
- [ ] Retention purge schedule (function exists; no schedule created)

## P5 — Central n8n automation (CONDITIONAL)
- [x] Workflow registry, durable event outbox, dispatcher with backoff/dead-letter, scoped inbound API, Super Admin screen, contracts and report
- [ ] Connect central n8n (blocked: needs n8n connection) and verify live Morning Brief delivery + n8n-originated task callback
- [ ] Clean up P5 test fixtures (needs authorisation)

- [ ] P5.6 native automation remediation — candidates developed and tested in isolation; production activation and full acceptance remain on HOLD

## P5.6 — HOLD: non-disruptive safety development (2026-11-26)
- [x] Atomic sender exclusion and genuine concurrent-load tests, including 600-second lease/clock-shifted expiry and late completion
- [x] Signed outbound adapter and durable inbound idempotency candidates, isolated from legacy sender
- [x] Recovery controls and database replay, tenant isolation and protected cleanup tests
- [x] Verify exact historical event/delivery mapping and explicit held disposition of all four deliveries
- [x] Runbook, evidence report and fresh-backup procedure — docs/phase5.6-hold-safety-report.md
- [ ] Signed-in recovery UI verification — blocked: requester has no matching app account; requires authorised session
- [ ] Real signed receiver/callback verification — blocked: n8n and signing credentials not configured
- [ ] Fresh fenced snapshot, complete migration replay and post-send rollback verification — blocked by HOLD; not inferred from laboratory passes
- [ ] Live cutover — NOT AUTHORISED; no sender, schedule, legacy trigger or production queue changes

P5.6 remains NOT ACCEPTED. Fresh final backup and all live acceptance gates precede a separate owner approval.

## P5.6 — Controlled live verification: baseline gate (2026-11-26)
- [x] Read-only baseline: 15/15 snapshot rows match; historical mapping, sender/triggers/schedules unchanged
- [ ] Isolation readiness — blocked: separate hosted environment, dedicated receiver and test credentials not verified; no production test organisation created
- [x] Present baseline and isolation results before any further probes — docs/phase5.6-live-baseline-isolation-report.md; stopped at this gate
- [ ] Subsequent isolated live probes — blocked until baseline review and verified separate test infrastructure; legacy remains sole production sender
- [ ] Final operational rollback/reconciliation — requires counts, history, ownership and pending-retry comparisons; cutover needs separate explicit approval

- [x] Stage 2 (migration 0018) installed and validated in staging — report docs/phase5.6-staging-stage2-migration0018-report.md
- [ ] Optional: committed rollback/reapply of 0018 (waits on owner changing the breaking-migration permission)
- [ ] Stage 3 — transferred under conditional authorisation (Groups A–D, F1, phase0 mock); awaits owner review and acceptance. Business Discovery and Stage 4 not authorised.

## Stage 3.1 — Targeted runtime corrections (staging only)
- [x] Verify exact starting checkpoint, protected files and read-only database baseline
- [x] Preserve post-provider and validation-failure usage; expose persistence diagnostics; count search attempts separately
- [x] Add and run deterministic regressions (123 passed; integration tests excluded under no-write boundary)
- [x] Run typecheck/build/lint and integrity checks; record evidence and limitations in the Stage 3.1 report
- [ ] Stage 3.1 owner review/acceptance — corrections verified locally; no later stage authorised

## Stage 3.1 — Independent lint remediation (staging only)
- [x] Reproduce Stage 3 and Stage 3.1 lint counts; separate 50 added-line findings from inherited findings
- [x] Format only Stage 3.1 additions/minimal enclosing test constructs; no seven-file Prettier run
- [x] Remove the confirmed redundant social-search catch without changing error propagation
- [x] Verify 123 tests, 307 assertions, typecheck, build and semantic lint; 16/16 protected hashes unchanged
- [x] Diagnose full-lint timeout as generated `.oj-cache` traversal; complete source audit with command-line-only cache exclusion
- [x] Record PASS WITH LIMITATIONS in docs/phase5.6-staging-stage3.1-lint-remediation-report.md
- [ ] Owner review — 233 inherited reviewed-file formatting findings and repository-wide lint/tooling debt remain; no later stage authorised

## Stage 3.2 Phase A — Read-only runtime readiness
- [x] Verify exact Stage 3.1 checkpoint, 16 protected hashes, staging identity and live database baseline
- [x] Trace actual native paths, permissions, accounting, side effects and cleanup dependencies without execution
- [x] Produce readiness report and gated synthetic/provider-free test plan — docs/phase5.6-staging-stage3.2-readiness-report.md
- [ ] Owner approval of B1 harness scope/actual sequence, B2 transactional checks, and B3 fixtures/isolation/cleanup — signed-in integration BLOCKED; no execution authorised

P5.6 NOT ACCEPTED. Production cutover HOLD. Business Discovery and Stage 4 deferred.

## Stage 3.2 B1 — Isolated in-memory runtime harness
- [x] Verify exact Phase A checkpoint, staging metadata, protected hashes and Stage 3.1 runtime bytes without hosted data access
- [x] Create kernel/JS network-denied runner, strict in-memory ports, provider mocks and resource ceilings
- [x] Run B1 41/0 and approved deterministic suite 123/0; expected-negative network/budget probes exit 1
- [x] Document PARTIAL: AI projection, finish persistence and late-success inconsistencies reproduced without runtime fixes
- [ ] Owner review of B1 evidence/findings — no fixes, B2/B3, Business Discovery or Stage 4 authorised

P5.6 NOT ACCEPTED. Production cutover HOLD.

## Stage 3.2 C1 — Runtime usage projection and lifecycle integrity corrections
- [x] C12 strict AI usage projection; D5/D6 verified finish outcome and saved-work disclosure; D9 eligibility check before every late commit
- [x] C1 27/0, B1 41/0, baseline 123/0 under kernel/JS fences; 16 protected files identical — docs/phase5.6-staging-stage3.2-c1-corrections-report.md
- [ ] Owner review of C1 (PARTIAL: D9 check-then-write atomicity needs B2/DB approval) — no B2, B3, Business Discovery or Stage 4 authorised

P5.6 NOT ACCEPTED. Production cutover HOLD.

## Fuur.ai website discovery pilot — staging only

- [x] D1: run, finding and immutable review contract; guarded approval; scoped reads.
- [x] D2: provider-injected engine, evidence validation, URL/robots guards, limits and failure accounting.
- [x] D3: synthetic Fuur tenant and Business Brain review section.
- [x] Finish D1 permission/concurrency hardening and rerun staging verification.
- [x] Exercise the full review workflow in the running staging app with synthetic fixtures.
- [x] Record evidence, exact changes and D4 readiness procedure; commit D1–D3.
- [x] D4-A: server-only evidence sealing, fixed Fuur.ai host boundary, read-only provider/model checks, cost assessment and regressions — docs/fuur-website-discovery-d4a-preflight-report.md
- [x] D4-B approval package (documentation and read-only checks only) — docs/fuur-website-discovery-d4b-approval-package.md
- [x] Save D4-B final readiness audit — docs/fuur-website-discovery-d4b-final-readiness-verification.md; NOT READY, execution remains unauthorised
- [x] Record Firecrawl billing screenshots — no card shown, PAYG off, Default key no limit; numeric monthly cap and connection linkage unverified; final-readiness addendum records qualifications.
- [x] Record Lovable AI limit — owner set an all-projects default of 1 AI credit daily with Pause AI and email alert; wider scope chosen on purpose; not a guaranteed money cap.
- [ ] Set Lovable AI daily spending limit — pending owner/admin action; no setting changed.
- [ ] D4-B single live staging run — NOT AUTHORISED; waits on owner approval, permission/processor scope, AI limit, model/risk approval and single-run safeguards; Firecrawl connection linkage remains unverified.

Stage 3.2 execution and production cutover HOLD; dispatch LEGACY; P5.6 NOT ACCEPTED; B3 NOT STARTED.
\n- D4-B Step 3 (Gemini and processing risks): read-only report saved in `docs/fuur-website-discovery-d4b-step3-gemini-processing-report.md`; six owner decisions open (AI app context, training setting, past-due plan, processor scope, Firecrawl logs, model). Live run NOT AUTHORISED.
