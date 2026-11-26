import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { inboundTaskUpdate } from "@/lib/n8n";

export const Route = createFileRoute("/api/v1/tasks/$taskId")({
  server: { handlers: { PATCH: async ({ request, params }) => {
    const { handleInbound } = await import("@/lib/n8n.server");
    const id = z.string().uuid().safeParse(params.taskId);
    if (!id.success) return Response.json({ error: "invalid_task_id" }, { status: 400 });
    return handleInbound(request, "tasks.update", "tasks:write", v => inboundTaskUpdate.safeParse(v), async (admin, auth, body) => {
      const { business_id, ...changes } = body;
      // Exact organisation + business filter: a task outside the credential scope is indistinguishable from missing.
      const { data, error } = await admin.from("org_tasks").update(changes).eq("id", id.data).eq("organization_id", auth.organization_id).eq("business_id", business_id).select("id").maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return { status: 404, body: { error: "not_found" } };
      return { status: 200, record_id: data.id, body: { id: data.id } };
    });
  } } },
});
