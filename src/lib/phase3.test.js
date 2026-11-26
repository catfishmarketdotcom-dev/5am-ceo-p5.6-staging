import { test, expect } from "bun:test";
import { mergeAgentSettings, pausedAgentIds } from "./execution";
import { businessBrainContext } from "./business-brain";

test("business prompt override wins over organisation default", () => {
  const s = mergeAgentSettings([{ agent: "scout", enabled: true, custom_prompt: "org", business_id: null }, { agent: "scout", enabled: true, custom_prompt: "biz", business_id: "b1" }]);
  expect(s).toEqual([{ agent: "scout", enabled: true, custom_prompt: "biz" }]);
});
test("organisation default prompt applies when business has no override", () => {
  expect(mergeAgentSettings([{ agent: "ceo", enabled: true, custom_prompt: "org", business_id: null }])[0]?.custom_prompt).toBe("org");
});
test("a pause at organisation level cannot be re-enabled by a business override", () => {
  const rows = [{ agent: "social", enabled: false, custom_prompt: null, business_id: null }, { agent: "social", enabled: true, custom_prompt: null, business_id: "b1" }];
  expect(mergeAgentSettings(rows)[0]?.enabled).toBe(false);
  expect(pausedAgentIds(rows).has("social")).toBe(true);
});
test("a business-level pause pauses the agent", () => {
  expect(pausedAgentIds([{ agent: "scout", enabled: false, business_id: "b1" }]).has("scout")).toBe(true);
});
test("brain context contains only the supplied business and its knowledge", () => {
  const ctx = businessBrainContext({ name: "Alpha Foods", sector: "Food", competitors: "Beta Bites", goals: ["Grow revenue"] }, [{ title: "Pricing memo", kind: "note", content: "Keep margins above 30%" }]);
  expect(ctx).toContain("Business: Alpha Foods");
  expect(ctx).toContain("Competitors: Beta Bites");
  expect(ctx).toContain("Pricing memo");
  expect(ctx).toContain("Country: not supplied");
});
test("no company name is hardcoded into the brain context", () => {
  expect(businessBrainContext({ name: "Zed" })).not.toMatch(/IAM\.ng/i);
});
