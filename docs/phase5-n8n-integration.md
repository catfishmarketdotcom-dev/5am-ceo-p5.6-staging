# Phase 5 — Central n8n integration contract and test guide

One central n8n deployment serves every organisation. n8n is an automation engine only: the database is the source of truth and native agents own reasoning.

## Configuration (server-only)
| Setting | Source |
|---|---|
| n8n base URL + API key | n8n connector link (`N8N_API_KEY`), routed through the Lovable connector gateway with `LOVABLE_API_KEY`. The instance URL never reaches app code. |
| Webhook base | Same gateway (`/webhook/{path}`); per-workflow path in `n8n_workflows.configuration.webhook_path`. |
| Timeout | `N8N_TIMEOUT_MS` (default 10000, clamped 1–30 s). |
| Retry policy | 8 attempts, backoff 1, 2, 4 … min capped at 6 h, then `dead` (dead-letter). |

Connection test: Automation → **Test connection** (lists workflows via `GET /api/v1/workflows`).

## Outbound events
Captured by database triggers in the same transaction as the source write (`n8n_events`, unique idempotency key), fanned out to every enabled workflow for that event type (`n8n_workflow_executions`). Dispatcher `/api/public/jobs/n8n-dispatch` runs every 5 minutes (288 runs/day) via managed schedule `p5-n8n-dispatch`, leasing rows with `SKIP LOCKED`.

Envelope:
```json
{ "event_id": "uuid", "event_type": "task.created", "organization_id": "uuid", "business_id": "uuid",
  "timestamp": "ISO", "initiating_user_id": "uuid|null", "record": { "type": "task", "id": "uuid" },
  "data": { "priority": 2, "status": "pending" },
  "delivery": { "id": "uuid", "workflow_key": "…", "test": false },
  "callback": { "api_base": "https://…/api/v1", "results_url": "https://…/api/v1/workflow-results" } }
```
`data` is allow-listed per event (no titles, notes, emails, brief content). Events: `brief.generated`, `task.created`, `opportunity.found`, `mention.received`, `mention.high_urgency` (urgency ≥ 8), `agent.execution.completed`, `agent.execution.failed`.

## Inbound API (`/api/v1/*`)
Header `Authorization: Bearer 5amc_svc_…` (issued once by a Super Admin; only SHA-256 hash stored). Organisation always comes from the credential; `organization_id` in a body is rejected. `business_id` is required and must belong to the credential organisation (and its business scope, if set).

| Method/path | Scope | Notes |
|---|---|---|
| POST `/api/v1/tasks` | tasks:write | `{business_id,title,detail?,priority?,due_date?,agent?}` → 201 `{id}` |
| PATCH `/api/v1/tasks/{id}` | tasks:write | exact org+business filter; out-of-scope = 404 |
| POST `/api/v1/opportunities` | opportunities:write | duplicate URL → 409 |
| POST `/api/v1/workflow-results` | workflow_results:write | `{business_id,delivery_id,status:succeeded|failed,…}` |
| POST `/api/v1/prospects` | — | 501: CRM not implemented |
| POST `/api/v1/agent-executions` | — | 501: service-triggered runs not approved |

Errors: 400 invalid_payload, 401 missing/invalid/expired/revoked, 403 scope_denied/business_out_of_scope/organization_inactive, 409 business_archived, 429 rate_limited (+Retry-After). Every call is written to `n8n_api_audit`.

## Initial workflow contracts
Morning Brief notification, Lead discovery, Opportunity notifications, Content production, Sales follow-up, Business Brain indexing, Research collection, Executive alerts — defined in `src/lib/n8n.ts`. **None is active.** A workflow can only be enabled after a passing **Test** from the Automation screen; changing its event or webhook path disables it and clears the test result.

## Integration test procedure
1. Link n8n connector; Automation → Test connection passes.
2. In n8n create a Webhook node (POST, production path e.g. `morning-brief`) and publish the workflow.
3. Register "Morning Brief notification" with that path → Test → status passed → enable.
4. Generate a brief; within 5 min (or **Dispatch queue now**) the execution shows `delivered` and n8n shows the run.
5. Issue a credential (tasks:write, workflow_results:write); from n8n HTTP Request POST `/api/v1/tasks` → 201, task visible in the business.
6. Repeat with another organisation's business_id → 403; with revoked key → 401.
7. Downtime: deactivate the n8n workflow, create a task → delivery goes `failed` with backoff; reactivate → next dispatch delivers.
