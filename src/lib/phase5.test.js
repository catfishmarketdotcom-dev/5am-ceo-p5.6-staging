import { test, expect } from "bun:test";
import { buildEventEnvelope, backoffMinutes, deliveryStateAfterFailure, inboundTaskCreate, inboundTaskUpdate, inboundWorkflowResult, initialWorkflows, n8nEventTypes } from "./n8n";

const ev = { id: "11111111-1111-4111-8111-111111111111", event_type: "task.created", organization_id: "22222222-2222-4222-8222-222222222222", business_id: "33333333-3333-4333-8333-333333333333", initiating_user_id: null, record_type: "task", record_id: "44444444-4444-4444-8444-444444444444", payload: { priority: 2, status: "pending", detail: "confidential notes", email: "a@b.c" }, created_at: "2026-11-24T05:00:00Z" };

test("envelope carries required identity fields", () => {
  const e = buildEventEnvelope(ev, "wf", "d1", "https://x.app");
  expect([e.event_id, e.event_type, e.organization_id, e.business_id, e.timestamp]).toEqual([ev.id, "task.created", ev.organization_id, ev.business_id, ev.created_at]);
  expect(e.record).toEqual({ type: "task", id: ev.record_id });
});
test("envelope drops non-allow-listed confidential fields", () => {
  const e = buildEventEnvelope(ev, "wf", "d1", "https://x.app");
  expect(e.data).toEqual({ priority: 2, status: "pending" });
});
test("backoff doubles per failure and caps at six hours", () => {
  expect([0, 1, 2, 3].map(backoffMinutes)).toEqual([1, 2, 4, 8]);
  expect(backoffMinutes(20)).toBe(360);
});
test("eighth failed attempt dead-letters the delivery", () => {
  expect(deliveryStateAfterFailure(6)).toBe("failed");
  expect(deliveryStateAfterFailure(7)).toBe("dead");
});
test("inbound task payload rejects an organisation_id field", () => {
  expect(inboundTaskCreate.safeParse({ business_id: ev.business_id, title: "Call back", organization_id: ev.organization_id }).success).toBe(false);
});
test("inbound task payload requires a business", () => {
  expect(inboundTaskCreate.safeParse({ title: "Call back" }).success).toBe(false);
});
test("inbound task update rejects unknown statuses and empty changes", () => {
  expect(inboundTaskUpdate.safeParse({ business_id: ev.business_id, status: "deleted" }).success).toBe(false);
  expect(inboundTaskUpdate.safeParse({ business_id: ev.business_id }).success).toBe(false);
});
test("workflow result accepts only succeeded or failed", () => {
  expect(inboundWorkflowResult.safeParse({ business_id: ev.business_id, delivery_id: ev.id, status: "active" }).success).toBe(false);
});
test("eight initial workflows are defined against approved event types", () => {
  expect(initialWorkflows.length).toBe(8);
  expect(initialWorkflows.every(w => n8nEventTypes.includes(w.event_type))).toBe(true);
});
