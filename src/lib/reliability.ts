import type { LifecyclePersistence } from "./execution";
import { z } from "zod";

export const taskStatuses = ["pending", "in_progress", "blocked", "done", "archived"] as const;
export const taskStatusSchema = z.enum(taskStatuses);
export const taskStatusLabels: Record<(typeof taskStatuses)[number], string> = {
  pending: "Pending", in_progress: "In progress", blocked: "Blocked", done: "Done", archived: "Archived",
};
export function isOpenTask(status: string): boolean {
  return status === "pending" || status === "in_progress" || status === "blocked";
}

/** A single captured instant supplies the cron window, prompt, and stored date. */
export function businessClock(timezone: string, now: Date) {
  if (!timezone.trim() || !Number.isFinite(now.getTime())) throw new Error("Set a valid timezone in Settings before generating a brief.");
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
    }).formatToParts(now);
    const part = (name: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === name)?.value;
    const year = part("year"), month = part("month"), day = part("day"), hour = part("hour");
    if (!year || !month || !day || !hour) throw new Error("Invalid date");
    return { date: `${year}-${month}-${day}`, hour: Number(hour) };
  } catch {
    throw new Error("Set a valid timezone in Settings before generating a brief.");
  }
}

export function normalizeSourceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.*|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.href;
  } catch { return null; }
}

export type BriefRunResult =
  | { status: "ready" | "reused"; briefId: string; executionId?: string; lifecycle?: LifecyclePersistence }
  | { status: "in_progress"; retryAt: string };