import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/v1/prospects")({
  server: { handlers: { POST: async () => (await import("@/lib/n8n.server")).notSupported("prospects.create", "CRM is not implemented yet.") } },
});
