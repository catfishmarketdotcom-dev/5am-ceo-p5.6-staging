import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { tenantInput } from "./organization-context";
import { z } from "zod";

export const generateBrief = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => tenantInput.extend({ regenerate: z.boolean().default(false) }).parse(input))
  .handler(async ({ context, data }) => {
    const { requireOrganization } = await import("./organizations.server");
    const scope = await requireOrganization(context.supabase, context.userId, data, "operate");
    if (!scope.business) throw new Error("Select a business first.");
    const { generateBriefForUser } = await import("@/lib/briefs.server");
    return generateBriefForUser(context.supabase, context.userId, { ...data, businessId: scope.business.id });
  });
