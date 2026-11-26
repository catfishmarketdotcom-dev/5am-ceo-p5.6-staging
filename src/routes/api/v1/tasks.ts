import { createFileRoute } from "@tanstack/react-router";
import { inboundTaskCreate } from "@/lib/n8n";

// n8n → platform: create a task inside the credential's organisation (and business scope).
export const Route = createFileRoute("/api/v1/tasks")({
  server: { handlers: { POST: async ({ request }) => {
    const { handleInbound } = await import("@/lib/n8n.server");
    return handleInbound(request, "tasks.create", "tasks:write", v => inboundTaskCreate.safeParse(v), async (admin, auth, body) => {
      const { data, error } = await admin.from("org_tasks").insert({
        organization_id: auth.organization_id, business_id: body.business_id, user_id: auth.created_by,
        title: body.title, detail: body.detail ?? null, priority: body.priority ?? 3, due_date: body.due_date ?? null,
        agent: body.agent ?? "n8n", status: "pending",
      }).select("id").single();
      if (error) throw new Error(error.message);
      return { status: 201, record_id: data.id, body: { id: data.id } };
    });
  } } },
});
