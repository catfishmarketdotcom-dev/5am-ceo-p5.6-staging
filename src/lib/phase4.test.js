import { test, expect } from "bun:test";
import { agentKeys, agentRegistry, delegationAllowed, statusForResult, outputSchemas, keyForRole } from "./agent-registry";
import { agents } from "./agents";

test("all eight canonical agents are registered and map to roster roles", () => {
  expect([...agentKeys]).toEqual(["avery", "rhea", "nova", "iris", "marcus", "juno", "elena", "theo"]);
  expect(new Set(agentKeys.map(k => agentRegistry[k].role_id))).toEqual(new Set(agents.map(a => a.id)));
});
test("only Avery, Rhea and Nova have native runtimes", () => {
  expect(agentKeys.filter(k => agentRegistry[k].runtime_type === "native")).toEqual(["avery", "rhea", "nova"]);
});
test("only Avery may delegate", () => {
  expect(agentKeys.filter(k => agentRegistry[k].required_permissions.includes("delegate"))).toEqual(["avery"]);
});
test("delegation to self is blocked", () => expect(delegationAllowed([], "avery", "avery", 0)).toBe(false));
test("delegation back to an ancestor is blocked", () => expect(delegationAllowed(["avery"], "rhea", "avery", 1)).toBe(false));
test("delegation beyond depth 3 is blocked", () => expect(delegationAllowed(["a", "b", "c"], "d", "theo", 3)).toBe(false));
test("delegation to a fresh agent within depth is allowed", () => expect(delegationAllowed([], "avery", "theo", 0)).toBe(true));
test("rate-limited results map to cooling-down status", () => {
  expect(statusForResult({ success: false, error: { code: "RATE_LIMITED", message: "x" } }).status).toBe("rate_limited");
  expect(statusForResult({ success: false, error: { code: "AI_FAILED", message: "x" } })).toEqual({ status: "failed", error: "AI_FAILED" });
});
test("Scout output without a valid source URL fails its contract", () => {
  expect(outputSchemas.rhea.safeParse({ opportunities: [{ title: "T", summary: "", source_url: "not a url", score: 50, category: "press" }] }).success).toBe(false);
});
test("unknown roles cannot be resolved to a registry key", () => expect(() => keyForRole("nobody")).toThrow());
