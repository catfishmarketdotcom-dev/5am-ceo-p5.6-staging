import { tenantInput } from "./organization-context";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const runSocialSweep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(tenantInput)
  .handler(async ({ context, data }) => {
    const { requireOrganization } = await import("./organizations.server");
    const scope = await requireOrganization(context.supabase, context.userId, data, "operate");
    if (!scope.business) throw new Error("Select a business first.");
    const { runSocialSweepForUser } = await import("@/lib/social.server");
    const { executionHttpResponse } = await import("@/lib/execution-control.server");
    return executionHttpResponse(await runSocialSweepForUser(context.supabase, context.userId, { ...data, businessId: scope.business.id }));
  });

export const regenerateReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    tenantInput
      .extend({
        mentionId: z.string().uuid(),
        tone: z.string().min(1).max(40).default("warm, professional"),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { requireOrganization } = await import("./organizations.server");
    const scope = await requireOrganization(context.supabase, context.userId, data, "operate");
    if (!scope.business) throw new Error("Select a business first.");
    const { regenerateReplyForMention } = await import("@/lib/social.server");
    return regenerateReplyForMention(
      context.supabase,
      context.userId,
      data.mentionId,
      data.tone,
      { ...data, businessId: scope.business.id },
    );
  });
