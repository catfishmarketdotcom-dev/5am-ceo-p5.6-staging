# Phase 5 acceptance report — Central n8n automation infrastructure

**Decision: CONDITIONAL.** Platform-side infrastructure is built and verified; no n8n instance is connected yet, so the two acceptance items that require a live n8n round-trip are unverified.

## Files changed
- `drizzle/migrations/0013_p5_central_n8n_automation.sql` (new)
- `src/lib/n8n.ts`, `src/lib/n8n.server.ts`, `src/lib/n8n.functions.ts` (new)
- `src/routes/api/v1/tasks.ts`, `src/routes/api/v1/tasks/$taskId.ts`, `src/routes/api/v1/opportunities.ts`, `src/routes/api/v1/workflow-results.ts`, `src/routes/api/v1/prospects.ts`, `src/routes/api/v1/agent-executions.ts` (new)
- `src/routes/api/public/jobs/n8n-dispatch.ts` (new), `src/routes/_authenticated/dashboard.automation.tsx` (new)
- `src/components/dashboard-shell.tsx` (Automation nav for platform admins)
- `src/lib/phase5.test.js` (new); docs `phase5-n8n-integration.md`, `phase5-report.md`, `phase-acceptance.md`; `AGENTS.md`; `roadmap.md`

## Migrations added
- `0013_p5_central_n8n_automation`: `n8n_workflows`, `n8n_events`, `n8n_workflow_executions`, `n8n_service_credentials`, `n8n_api_rate`, `n8n_api_audit`; capture triggers on briefs/tasks/opportunities/mentions/agent_executions; service-role-only `p5_emit`, `p5_claim_deliveries`, `p5_finish_delivery`, `p5_authorize_service`.
- Managed schedule `p5-n8n-dispatch` (`*/5 * * * *`, 288 runs/day).
- Data: platform `admin` role granted to the project owner account; P5 test fixtures (below).

## Tests run
- `bun test` phase0–phase5 unit: **73 pass, 0 fail** (9 new P5).
- Typecheck: clean.
- Live HTTP against `/api/v1` (dev server): valid create 201; no token 401; unknown 401; expired 401; revoked 401; Org B business 403; other business in same org with business-scoped key 403; `organization_id` injection 400; wrong scope 403; rate limit 429 with Retry-After; prospects 501; dispatcher without cron auth 401. All 14 calls audited.
- Live DB: brief/task inserts produced `brief.generated`/`task.created` events; 4 deliveries queued while n8n disconnected (survive downtime); simulated outage → `failed`, retry_count 1, next attempt ≈ 60 s; Org B owner sees 0 Org A runs/events and 0 credentials/workflows; `authenticated` cannot execute emit/claim/authorize functions.

## Failed tests
- None observed. Two TypeScript errors during development (nullable org id, optional RPC arg) were fixed before the final run.

## Unrun, blocked, or unverified checks
- **A test Morning Brief event reaches central n8n** — blocked: n8n not connected.
- **A valid n8n callback creates a task** — verified with a platform-issued credential over HTTP, not from an actual n8n node.
- Workflow Test button, connection test, and dispatcher delivery against real n8n — blocked on connection.
- Dead-letter after 8 real attempts — only the first backoff step exercised live; later steps covered by unit test of the same formula.
- Hosted (published) execution of the 5-minute schedule — unverified.
- Automation screen rendered in a signed-in browser — not checked this phase.

## Unresolved risks
- Delivery is at-least-once: n8n workflows must de-duplicate on `delivery.id`/`event_id`.
- `/api/v1/*` is outside `/api/public/`; if the published site is made private, n8n calls would be blocked by site auth.
- Rate limiting is a fixed 1-minute window per credential (custom, database-backed).
- Inbound-created records are attributed to the Super Admin who issued the credential (attribution only).
- Service-triggered agent runs and CRM prospects return 501.
- Test fixtures remain for authorised cleanup: credentials `p5-test-*`, workflow `p5_test_sink` (disabled after testing; its 4 queued test deliveries stay held), tasks titled "P5 n8n callback task"/"rate*", brief "P5 test brief" (2030-01-01) in P4 Orchestration Org.

## Out of scope
- Building the n8n workflows themselves, billing, CRM, per-customer n8n instances.
