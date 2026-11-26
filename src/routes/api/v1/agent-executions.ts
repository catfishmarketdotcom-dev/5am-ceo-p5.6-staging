import { createFileRoute } from "@tanstack/react-router";

// Native agents run with a member's authenticated context; service-triggered runs are not approved yet.
export const Route = createFileRoute("/api/v1/agent-executions")({
  server: { handlers: { POST: async () => (await import("@/lib/n8n.server")).notSupported("agent_executions.trigger", "Service-triggered agent runs are not approved in this phase.") } },
});
