import { createFileRoute } from "@tanstack/react-router";

/**
 * Cron endpoint: invoked every 15 min by pg_cron.
 * For each user whose local time is currently in the wake-up hour,
 * generate the timezone business-date brief through an atomic execution claim.
 *
 * Authenticated using private bearer credentials (never a publishable key).
 */
export const Route = createFileRoute("/api/public/hooks/generate-briefs")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeBriefCron } = await import("@/lib/cron-auth.server");
        const rejected = await authorizeBriefCron(request);
        if (rejected) return rejected;
        const body = await request.text();
        if (body.trim() && body.trim() !== "{}") return Response.json({ error: "Invalid schedule body" }, { status: 400 });

        const { supabaseAdmin } = await import(
          "@/integrations/supabase/client.server"
        );
        const { generateBriefForUser } = await import("@/lib/briefs.server");
        const { businessClock } = await import("@/lib/reliability");

        const { data: organizations, error } = await supabaseAdmin.from("organizations").select("id,timezone,wake_hour").eq("status","active");
        const { data: businesses, error: businessError } = await supabaseAdmin.from("org_businesses").select("id,organization_id").is("archived_at", null);
        const { data: members, error: memberError } = await supabaseAdmin.from("organization_memberships").select("organization_id,user_id,role").eq("status","active").in("role",["owner","admin","manager"]);
        if (error || businessError || memberError) return Response.json({ ok:false,error:"Brief scheduling is temporarily unavailable." },{status:500});

        const now = new Date();
        const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();

        let triggered = 0;
        let failed = 0;
        let skipped = 0;

        for (const p of organizations ?? []) {
          try {
            const local = businessClock(p.timezone ?? "UTC", now);
            if (local.hour !== (p.wake_hour ?? 5)) continue;
            const actor = members?.find(m => m.organization_id === p.id && m.role === "owner") ?? members?.find(m => m.organization_id === p.id);
            if (!actor) { skipped++; continue; }
            for (const b of (businesses ?? []).filter(b => b.organization_id === p.id)) {
              const result = await generateBriefForUser(supabaseAdmin, actor.user_id, { now, organizationId: p.id, businessId: b.id, trigger: "schedule" });
              if (result.status === "ready") triggered++; else skipped++;
            }
          } catch (e) {
            failed++;
            console.error("generate-briefs: one scheduled brief failed; settings or provider work unavailable.");
          }
        }

        return Response.json({
          ok: true,
          checked: organizations?.length ?? 0,
          triggered,
          failed,
          skipped,
          utcMinutes,
        });
      },
    },
  },
});
