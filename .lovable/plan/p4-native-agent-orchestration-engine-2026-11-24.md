# P4 — Native Agent Orchestration Engine

All agent thinking stays inside the app. n8n is not used in this phase. Agents that don't have their own engine yet say so clearly. They never pretend they ran.

## What you will see
- **Agent Activity page** gets two tabs. **Runs** lists each agent run with its status, start time, how long it took, estimated cost, what started it (you, the schedule, or another agent), retries and any error. **Agent messages** shows real hand-offs between agents, such as Avery asking Rhea for signals. Each message links to the runs on both sides. The old activity log stays as a third tab.
- **Tasks** show "delegated by Avery → Theo" where an agent assigned the work. Statuses become pending, in progress, blocked, done and archived. Existing statuses are mapped across.
- **Morning Brief** gets a "Team contributions" panel. For each of the eight agents it shows one of: Ran, Paused, Cooling down, Failed, or Not yet available.

## Agent runtime status (honest)
| Agent | Runtime |
|---|---|
| Avery (CEO) | Native: brief synthesis |
| Rhea (Scout) | Native: live web search plus AI |
| Nova (Social) | Native: social sweep plus AI |
| Iris, Marcus, Juno, Elena, Theo | Registered, but each returns "not yet implemented" |

## Scope
1. **Agent registry**: a database table plus a matching code registry. It holds the key, name, role, description, runtime type (native or unavailable), enabled flag, triggers, input/output schema names, permissions and version. All eight keys are canonical: avery, rhea, nova, iris, marcus, juno, elena, theo. These map to the existing role ids, so current settings keep working.
2. **Execution engine**: one server service runs all 13 steps. It checks the person or system that started the run, active membership, the active business, the agent's status and pauses, role permission, and the existing shared cooldowns. It then loads Business Brain context, records the run, executes the agent, checks the result's structure, saves results, creates delegated tasks, saves integration events, and records the final status and cost.
3. **Run history** (`agent_executions`): every field in the spec. Repeat requests with the same idempotency key are de-duplicated. Retries link back to the original run. Indexes cover business, agent and time. A 180-day retention cleanup removes old runs.
4. **Delegation**: delegation is an explicit `delegate` step. The receiving agent must be registered, enabled and not paused. The run must be allowed to create tasks. Loops are blocked: a chain can be at most 3 deep, and the same agent can't appear twice. Every task records which agent delegated it, which agent received it, and which run it came from.
5. **Agent messages** (`agent_events`): typed events (request, result, delegation, unavailable, failure) between runs. Only real orchestrator events are stored. Nothing is generated to look like a conversation.
6. **Morning Brief**: the brief runs through the orchestrator. Avery's run starts child runs for the other seven agents. Today's working brief logic, daily claim and saving stay the same.
7. **Integration events outbox** (`agent_integration_events`): approved events are recorded as pending for n8n later. Nothing is sent out in this phase.

## Not included
n8n wiring, building engines for Iris, Marcus, Juno, Elena and Theo, billing, and notifications.

## Verification and acceptance
- Unit tests: registry completeness, loop and depth guard, output validation, status mapping.
- Live database tests with two businesses: org/business scoping, viewer denial, paused agent gives a paused run, unavailable agent gives a not-implemented run, delegation to a paused agent is rejected, retry linkage, idempotent replay.
- A regression run of the P1–P3 tests.
- A signed-in browser check of the Runs, Messages and Brief panels.
- A `docs/phase4-report.md` with files changed, migrations, tests, failures, risks and an explicit acceptance decision.

## Technical details
- Migration `0012_p4_orchestration`: creates `agent_registry` (seeded with the eight agents), `agent_executions`, `agent_events` and `agent_integration_events`. It adds delegation columns to `org_tasks` and a status mapping (open becomes pending, and so on) through a validation trigger. It also adds the security-definer RPCs `p4_start_execution` and `p4_finish_execution`, which check membership and business on every write, plus a retention function. RLS limits reads to active org members for that exact business. Writes go only through the RPCs.
- Code: `src/lib/agent-registry.ts` (client-safe), `src/lib/orchestrator.server.ts`, `src/lib/orchestrator.functions.ts`. Scout and Social are wrapped as runtimes that reuse `controlledExecution`. `generateBriefForUser` is refactored to call `orchestrate("avery")`.
