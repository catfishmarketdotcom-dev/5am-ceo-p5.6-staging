import { createFileRoute } from "@tanstack/react-router";
import { inboundOpportunityCreate } from "@/lib/n8n";

export const Route = createFileRoute("/api/v1/opportunities")({
  server: { handlers: { POST: async ({ request }) => {
    const { handleInbound } = await import("@/lib/n8n.server");
    return handleInbound(request, "opportunities.create", "opportunities:write", v => inboundOpportunityCreate.safeParse(v), async (admin, auth, body) => {
      const { data, error } = await admin.from("org_opportunities").insert({
        organization_id: auth.organization_id, business_id: body.business_id, user_id: auth.created_by,
        source_agent: "n8n", title: body.title, summary: body.summary ?? null, score: body.score ?? 0,
        source_url: body.source_url ?? null, payload: { origin: "n8n" },
      }).select("id").single();
      if (error?.code === "23505") return { status: 409, body: { error: "duplicate_opportunity" } };
      if (error) throw new Error(error.message);
      return { status: 201, record_id: data.id, body: { id: data.id } };
    });
  } } },
});
