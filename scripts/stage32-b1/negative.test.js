// Expected-failing child-process probes. Never included in the positive suites.
import { test, expect } from "bun:test";
import { setCallingTest, take, prohibited, denialSnapshot } from "./network-preload.js";

test("guard rejects swallowed violations with nonzero suite exit", () => {
  setCallingTest("expected-failing security probe");
  if (process.env.B1_NEGATIVE_PROBE === "network-negative") {
    expect(() => fetch("https://evidence.invalid")).toThrow("B1 denied network");
    expect(prohibited.network).toBe(1);
    console.log("B1_NEGATIVE_PROBE", JSON.stringify(denialSnapshot()));
  } else if (process.env.B1_NEGATIVE_PROBE === "budget-negative") {
    expect(() => take("ai", 101)).toThrow("B1 budget exceeded");
  } else {
    throw new Error("Explicit negative-probe selection required");
  }
  // The test deliberately catches the violation. Preload afterAll must still fail.
});