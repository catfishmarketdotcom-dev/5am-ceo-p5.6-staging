import { z } from "zod";

// Client-safe n8n integration contract. n8n is an automation engine, never the source of truth.
export const n8nEventTypes = ["brief.generated", "task.created", "opportunity.found", "mention.received", "mention.high_urgency", "agent.execution.completed", "agent.execution.failed"] as const;
export type N8nEventType = typeof n8nEventTypes[number];
export const serviceScopes = ["tasks:write", "opportunities:write", "workflow_results:write"] as const;
export type ServiceScope = typeof serviceScopes[number];
export const MAX_DELIVERY_ATTEMPTS = 8;
export const SERVICE_TOKEN_PREFIX = "5amc_svc_";

/** Minutes until the next attempt after `retryCount` failures (mirrors p5_finish_delivery). */
export function backoffMinutes(retryCount: number) { return Math.min(360, 2 ** Math.max(0, retryCount)); }
export function deliveryStateAfterFailure(retryCount: number, max = MAX_DELIVERY_ATTEMPTS) { return retryCount + 1 >= max ? "dead" : "failed"; }

const allowedDataKeys: Record<N8nEventType, string[]> = {
  "brief.generated": ["brief_date", "revision"],
  "task.created": ["priority", "status", "due_date", "agent"],
  "opportunity.found": ["score", "source_agent"],
  "mention.received": ["platform", "urgency", "intent", "sentiment"],
  "mention.high_urgency": ["platform", "urgency"],
  "agent.execution.completed": ["agent_key", "status", "trigger_type", "error_code", "duration_ms"],
  "agent.execution.failed": ["agent_key", "status", "trigger_type", "error_code", "duration_ms"],
};

export type StoredEvent = { id: string; event_type: string; organization_id: string; business_id: string; initiating_user_id: string | null; record_type: string; record_id: string; payload: unknown; created_at: string };

/** Builds the outbound envelope; only allow-listed, non-confidential fields leave the platform. */
export function buildEventEnvelope(event: StoredEvent, workflowKey: string, deliveryId: string, apiBase: string, test = false) {
  const type = event.event_type as N8nEventType;
  const source = (event.payload && typeof event.payload === "object" ? event.payload : {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  for (const key of allowedDataKeys[type] ?? []) if (key in source) data[key] = source[key];
  return {
    event_id: event.id, event_type: type, organization_id: event.organization_id, business_id: event.business_id,
    timestamp: event.created_at, initiating_user_id: event.initiating_user_id,
    record: { type: event.record_type, id: event.record_id }, data,
    delivery: { id: deliveryId, workflow_key: workflowKey, test },
    callback: { api_base: `${apiBase}/api/v1`, results_url: `${apiBase}/api/v1/workflow-results` },
  };
}

const uuid = z.string().uuid();
export const inboundTaskCreate = z.object({
  business_id: uuid, title: z.string().trim().min(2).max(200), detail: z.string().trim().max(4000).optional(),
  priority: z.number().int().min(1).max(5).optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  agent: z.string().trim().max(40).optional(), event_id: uuid.optional(),
}).strict();
export const inboundTaskUpdate = z.object({
  business_id: uuid, title: z.string().trim().min(2).max(200).optional(), detail: z.string().trim().max(4000).nullable().optional(),
  priority: z.number().int().min(1).max(5).optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  status: z.enum(["pending", "in_progress", "blocked", "done", "archived"]).optional(),
}).strict().refine(v => Object.keys(v).length > 1, "No changes supplied");
export const inboundOpportunityCreate = z.object({
  business_id: uuid, title: z.string().trim().min(3).max(240), summary: z.string().trim().max(2000).optional(),
  score: z.number().min(0).max(100).optional(), source_url: z.string().url().max(2000).optional(),
}).strict();
export const inboundWorkflowResult = z.object({
  business_id: uuid, delivery_id: uuid, status: z.enum(["succeeded", "failed"]),
  n8n_execution_id: z.string().trim().max(120).optional(), error_message: z.string().trim().max(500).optional(),
  result: z.record(z.unknown()).optional(),
}).strict();

/** Initial platform workflow contracts. None is active until configured in n8n and tested. */
export const initialWorkflows: { workflow_key: string; workflow_name: string; event_type: N8nEventType; agent_key: string | null; description: string; callbacks: string[] }[] = [
  { workflow_key: "morning_brief_notification", workflow_name: "Morning Brief notification", event_type: "brief.generated", agent_key: "avery", description: "Notify the business's chosen channel that today's brief is ready (link only, no brief content).", callbacks: ["workflow-results"] },
  { workflow_key: "lead_discovery", workflow_name: "Lead discovery", event_type: "mention.received", agent_key: "nova", description: "Enrich buying-intent mentions and propose opportunities back to the platform.", callbacks: ["opportunities", "workflow-results"] },
  { workflow_key: "opportunity_notifications", workflow_name: "Opportunity notifications", event_type: "opportunity.found", agent_key: "rhea", description: "Alert the team when Scout saves a new opportunity.", callbacks: ["workflow-results"] },
  { workflow_key: "content_production", workflow_name: "Content production", event_type: "task.created", agent_key: "elena", description: "Route content tasks to production tooling and report progress through task updates.", callbacks: ["tasks/{id}", "workflow-results"] },
  { workflow_key: "sales_follow_up", workflow_name: "Sales follow-up", event_type: "opportunity.found", agent_key: "marcus", description: "Create follow-up tasks for high-scoring opportunities.", callbacks: ["tasks", "workflow-results"] },
  { workflow_key: "business_brain_indexing", workflow_name: "Business Brain indexing", event_type: "brief.generated", agent_key: "iris", description: "Index approved knowledge for retrieval; results recorded only.", callbacks: ["workflow-results"] },
  { workflow_key: "research_collection", workflow_name: "Research collection", event_type: "agent.execution.completed", agent_key: "iris", description: "Collect external research after native runs and save findings as opportunities.", callbacks: ["opportunities", "workflow-results"] },
  { workflow_key: "executive_alerts", workflow_name: "Executive alerts", event_type: "mention.high_urgency", agent_key: "avery", description: "Escalate urgent mentions and failed agent runs to executives.", callbacks: ["tasks", "workflow-results"] },
];
