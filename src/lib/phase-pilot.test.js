import { test, expect } from "bun:test";
import { executionStatuses, retryAllowed } from "./agent-registry";

test("runs can be closed as abandoned or unknown", () => {
  expect(executionStatuses).toContain("abandoned");
  expect(executionStatuses).toContain("unknown");
});
test("an unknown outcome is never retryable", () => expect(retryAllowed("unknown")).toBe(false));
test("a running or successful run is not retryable", () => {
  expect(retryAllowed("running")).toBe(false);
  expect(retryAllowed("success")).toBe(false);
});
test("failed and abandoned runs may be retried manually", () => {
  expect(retryAllowed("failed")).toBe(true);
  expect(retryAllowed("abandoned")).toBe(true);
});
