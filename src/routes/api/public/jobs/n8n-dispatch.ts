import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Scheduled outbox dispatcher. Events stay queued (with backoff) while n8n is unavailable.
export const Route = createFileRoute("/api/public/jobs/n8n-dispatch")({
  server: { handlers: { POST: async ({ request }) => {
    const authFailure = await authenticateCronRequest(request);
    if (authFailure) return authFailure;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { dispatchDue, n8nConfig } = await import("@/lib/n8n.server");
    if (!n8nConfig().configured) return Response.json({ ok: true, skipped: "n8n not connected; events remain queued" });
    try {
      const summary = await dispatchDue(supabaseAdmin, new URL(request.url).origin, 50);
      return Response.json({ ok: true, ...summary });
    } catch { return Response.json({ ok: false, error: "Dispatch unavailable" }, { status: 500 }); }
  } } },
});
