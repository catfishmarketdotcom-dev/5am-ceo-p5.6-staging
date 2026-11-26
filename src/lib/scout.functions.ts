import { tenantInput } from "./organization-context";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const runScout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(tenantInput)
  .handler(async ({ context, data }) => {
    const { requireOrganization } = await import("./organizations.server");
    const scope = await requireOrganization(context.supabase, context.userId, data, "operate");
    if (!scope.business) throw new Error("Select a business first.");
    const { runScoutForUser } = await import("@/lib/scout.server");
    const { executionHttpResponse } = await import("@/lib/execution-control.server");
    return executionHttpResponse(await runScoutForUser(context.supabase, context.userId, { ...data, businessId: scope.business.id }));
  });
