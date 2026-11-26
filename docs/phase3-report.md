# Phase 3 — Multi-business workspace and Business Brain: acceptance report

## Files changed
- Migrations: `drizzle/migrations/0010_p3_multi_business_brain.sql`, `0011_p3_business_guard_order.sql`
- Server: `src/lib/organizations.functions.ts`, `organizations.server.ts`, `agent-policy.server.ts`, `execution.ts`, `briefs.server.ts`, `scout.server.ts`, `social.server.ts`, `routes/api/public/hooks/generate-briefs.ts`
- New: `src/lib/business-brain.ts`, `src/routes/_authenticated/dashboard.brain.tsx`
- UI: `dashboard-shell.tsx`, `dashboard.organization.tsx`, `dashboard.settings.tsx`, `onboarding.tsx`, `queries.ts`, `organization-records.ts`
- Tests: `src/lib/phase3.test.js`, `src/lib/phase3.integration.test.js`; fixtures updated in `phase0.test.js`, `phase1.integration.test.js`

## Migrations
- 0010: Business Brain columns + `archived_at` on `org_businesses`; `org_business_knowledge` (RLS: members read, owner/admin/manager write); `business_id` on keywords and agent settings; audited backfill of 17 tasks, 19 mentions, 2 logs and all keywords to each organisation's earliest business; `business_id` NOT NULL on briefs, tasks, opportunities, mentions, logs, keywords; business-scoped uniqueness; guard trigger (business in same organisation, not archived); archived businesses blocked in `p2_assert_owner`; business overrides honoured by `p2_agent_enabled` and the social write guard.
- 0011: guard trigger renamed so it runs after organisation/business scope filling.

## Tests run
- Unit: phase0, phase1, phase2, phase3 — 54 pass.
- Live: phase1 integration (9) + phase3 integration (11) — pass. Total **74 pass / 0 fail**.
- Browser (signed in): organisation page lists businesses with Open/Archive and asks the user to choose when none is active; Business Brain page loads the active business; no page errors.

## Failed tests
- First phase3 run: brief commit failed because the new guard ran before scope filling — fixed in 0011, re-run passed.
- Old fixtures broke on the new rules (fake client lacked `or/is`; a P1 task fixture had no business) — fixtures updated.
- `phase2.integration.test.js` not run: needs two separate test accounts, unavailable this run.

## Unresolved risks
- Deleting records of an archived business is still allowed (insert/update blocked).
- Knowledge sources are text/links only; no file upload.
- Notification preference is stored but no notification delivery exists yet.
- Fresh empty-database migration replay and hosted scheduled delivery remain unverified (carried from P1/P2).
- P3 test fixtures (organisation "P3 Isolation Org") remain and need authorised cleanup.

## Acceptance
- One organisation manages multiple businesses — **PASS**
- Switching businesses changes data and agent context — **PASS** (verified by scoped queries and tests; live AI output not exercised)
- No brief, task, opportunity or mention leaks across businesses — **PASS** for tested paths
- **P3 decision: CONDITIONAL** — pending P2 two-account regression run, live AI run per business, and the risks above.
