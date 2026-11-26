import { describe, expect, test } from "bun:test";
import { businessClock, normalizeSourceUrl, taskStatusSchema, isOpenTask } from "./reliability";

describe("P1 timezone business-date rules", () => {
  test("Los Angeles uses the previous business date before local midnight", () => {
    expect(businessClock("America/Los_Angeles", new Date("2026-11-21T00:30:00Z"))).toEqual({ date: "2026-11-20", hour: 16 });
  });
  test("Kiritimati uses the next business date east of UTC", () => {
    expect(businessClock("Pacific/Kiritimati", new Date("2026-11-21T11:30:00Z"))).toEqual({ date: "2026-11-22", hour: 1 });
  });
  test("midnight is hour zero, not twenty-four", () => {
    expect(businessClock("UTC", new Date("2026-11-21T00:00:00Z"))).toEqual({ date: "2026-11-21", hour: 0 });
  });
  test("spring DST skips 02:00 without changing the business date", () => {
    expect(businessClock("America/New_York", new Date("2026-03-08T06:59:00Z"))).toEqual({ date: "2026-03-08", hour: 1 });
    expect(businessClock("America/New_York", new Date("2026-03-08T07:00:00Z"))).toEqual({ date: "2026-03-08", hour: 3 });
  });
  test("fall DST repeats the hour on the same business date", () => {
    expect(businessClock("America/New_York", new Date("2026-11-01T05:30:00Z"))).toEqual({ date: "2026-11-01", hour: 1 });
    expect(businessClock("America/New_York", new Date("2026-11-01T06:30:00Z"))).toEqual({ date: "2026-11-01", hour: 1 });
  });
  test("invalid timezone fails instead of using UTC", () => {
    expect(() => businessClock("Invalid/Zone", new Date("2026-11-21T12:00:00Z"))).toThrow("valid timezone");
  });
});

describe("P1 finding identity rules", () => {
  test("tracking and fragments do not create another source", () => {
    expect(normalizeSourceUrl("https://EXAMPLE.org:443/tender?utm_source=social&b=2&a=1#top")).toBe("https://example.org/tender?a=1&b=2");
    expect(normalizeSourceUrl("https://example.org/tender?a=1&b=2&fbclid=abc")).toBe("https://example.org/tender?a=1&b=2");
  });
  test("meaningful source identifiers and path case remain distinct", () => {
    expect(normalizeSourceUrl("https://example.org/Tender?id=1")).not.toBe(normalizeSourceUrl("https://example.org/tender?id=1"));
    expect(normalizeSourceUrl("https://example.org/tender?id=1")).not.toBe(normalizeSourceUrl("https://example.org/tender?id=2"));
  });
  test("non-web and credential-bearing sources are rejected", () => {
    expect(normalizeSourceUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeSourceUrl("https://user:pass@example.org/item")).toBeNull();
  });
});

describe("P1 task status rules", () => {
  for (const status of ["pending", "in_progress", "blocked", "done", "archived"]) {
    test(`${status} is supported`, () => expect(taskStatusSchema.parse(status)).toBe(status));
  }
  test("unsupported task states fail validation", () => expect(taskStatusSchema.safeParse("completed").success).toBe(false));
  test("archived and done are excluded from open assignments", () => {
    expect(isOpenTask("archived")).toBe(false); expect(isOpenTask("done")).toBe(false);
    expect(isOpenTask("pending")).toBe(true); expect(isOpenTask("in_progress")).toBe(true); expect(isOpenTask("blocked")).toBe(true);
  });
});