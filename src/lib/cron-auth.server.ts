import { createHash, timingSafeEqual } from "node:crypto";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export function matchesPrivateBearer(request: Request, secret: string | undefined): boolean {
  const token = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!secret || !token) return false;
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(token), digest(secret));
}

export async function authorizeBriefCron(request: Request): Promise<Response | null> {
  if (matchesPrivateBearer(request, process.env['CRON_SECRET'])) return null;
  // Managed scheduling owns its separate private credential and rotation.
  if (process.env['LOVABLE_CRON_SECRET'] && await authenticateCronRequest(request) === null) return null;
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}