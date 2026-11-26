# Phase 4 — Native Agent Orchestration Engine: acceptance report

**Decision: CONDITIONAL**

## Files changed
- `drizzle/migrations/0012_p4_native_agent_orchestration.sql` (+ journal/snapshot), `src/integrations/supabase/types.ts`
- New: `src/lib/agent-registry.ts`, `src/lib/orchestrator.server.ts`, `src/lib/orchestrator.functions.ts`, `src/components/team-contributions.tsx`, `src/lib/phase4.test.js`, `src/lib/phase4.integration.test.js`
- Changed: `src/lib/briefs.server.ts`, `src/lib/reliability.ts`, `src/lib/queries.ts`, `src/routes/api/public/hooks/generate-briefs.ts`, `src/routes/_authenticated/dashboard.conversations.tsx`, `dashboard.briefing.tsx`, `dashboard.tasks.tsx`, `src/lib/phase0.test.js` (fake client for orchestrator calls), `AGENTS.md`, `roadmap.md`

## Migrations
- 0012: `agent_registry` (8 agents seeded; native: avery, rhea, nova), `agent_executions`, `agent_events`, `agent_integration_events`, delegation columns on `org_tasks`, RPCs `p4_start_execution`, `p4_finish_execution`, `p4_delegate_task`, `p4_enqueue_integration`, `p4_purge_executions` (180-day default, min 30, service role only).

## Tests run
- Unit: phase0–3 + phase4 — 64 pass, 0 fail (one phase0 brief test failed during development until the orchestrator honoured app-level pauses; fixed and re-run).
- Live: `phase4.integration.test.js` — 16 pass, 0 fail (registry, idempotent replay, unavailable runtime, business-scoped pause, cross-business parent denial, loop rejection, paused-receiver rejection, delegate permission, delegated task audit, duration/cost/failure reporting, retry linkage, business isolation, unapproved integration refusal, purge denial).
- Browser (test account): Runs and Agent messages tabs render recorded runs/events.

## Failed tests
None at close.

## Unresolved risks
- Viewer/member execution denial is enforced in `p4_assert_scope` but not exercised live (needs a second account).
- No successful live AI brief through the orchestrator was observed; the Team contributions panel was not seen with a real brief.
- Runs abandoned mid-flight (worker crash) stay `running`; no sweeper yet.
- Cost values are estimates, not provider billing.
- Retention purge is not scheduled.
- Iris, Marcus, Juno, Elena, Theo have no runtime (by design, reported as Not yet available).
- Standalone Scout/Social buttons still use the P1 cooldown path without an execution record.
- Test fixtures "P4 Orchestration Org" remain in the database.
- A pre-existing React duplicate-key console warning appears on the dashboard.

## Acceptance
| Criterion | Result |
|---|---|
| All eight agents registered | PASS |
| Only implemented runtimes execute | PASS |
| Execution org- and business-scoped | PASS (owner tested; lower roles unverified live) |
| Orchestrator coordinates without n8n | PASS |
