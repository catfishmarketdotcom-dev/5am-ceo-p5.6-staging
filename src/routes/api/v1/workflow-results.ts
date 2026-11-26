import { createFileRoute } from "@tanstack/react-router";
import { inboundWorkflowResult } from "@/lib/n8n";

export const Route = createFileRoute("/api/v1/workflow-results")({
  server: { handlers: { POST: async ({ request }) => {
    const { handleInbound } = await import("@/lib/n8n.server");
    return handleInbound(request, "workflow_results.record", "workflow_results:write", v => inboundWorkflowResult.safeParse(v), async (admin, auth, body) => {
      const { data, error } = await admin.from("n8n_workflow_executions").update({
        status: body.status, completed_at: new Date().toISOString(), n8n_execution_id: body.n8n_execution_id ?? undefined,
        error_message: body.status === "failed" ? (body.error_message ?? "Reported failed by n8n") : null,
        result: (body.result ?? null) as never,
      }).eq("id", body.delivery_id).eq("organization_id", auth.organization_id).eq("business_id", body.business_id)
        .in("status", ["delivered", "succeeded", "failed", "delivering"]).select("id").maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return { status: 404, body: { error: "not_found" } };
      return { status: 200, record_id: data.id, body: { id: data.id } };
    });
  } } },
});
