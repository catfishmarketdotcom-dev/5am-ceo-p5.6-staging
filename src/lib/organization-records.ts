import { mutateOrganizationRecord } from "./organizations.functions";
import { currentTenant } from "./organization-context";

export async function saveOrganizationRecord(table: "businesses" | "tasks" | "agent_settings" | "monitor_keywords" | "mentions" | "opportunities" | "business_knowledge", payload: Record<string, unknown>, id?: string) {
  return mutateOrganizationRecord({ data: { ...currentTenant(), table, action: "save", payload, ...(id ? { id } : {}) } });
}
export async function deleteOrganizationRecord(table: "businesses" | "tasks" | "monitor_keywords" | "business_knowledge", id: string) {
  return mutateOrganizationRecord({ data: { ...currentTenant(), table, action: "delete", id, payload: {} } });
}