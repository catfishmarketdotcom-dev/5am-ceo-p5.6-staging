import { test, expect } from "bun:test";
import { organizationRoles, canOperate, canAdminister, canReview, canEditTask, tenantInput, setTenant, currentTenant, clearTenant, tenantKey } from "./organization-context";

test("the five approved membership roles are the only roles", () => expect(organizationRoles).toEqual(["owner","admin","manager","member","viewer"]));
for (const role of ["owner","admin"]) test(`${role} can administer organisation settings`, () => expect(canAdminister(role)).toBe(true));
for (const role of ["manager","member","viewer"]) test(`${role} cannot administer organisation settings`, () => expect(canAdminister(role)).toBe(false));
for (const role of ["owner","admin","manager"]) test(`${role} can start agents`, () => expect(canOperate(role)).toBe(true));
for (const role of ["member","viewer"]) test(`${role} cannot start agents`, () => expect(canOperate(role)).toBe(false));
test("viewers cannot review records", () => expect(canReview("viewer")).toBe(false));
test("members can review records", () => expect(canReview("member")).toBe(true));
test("unknown roles fail closed", () => { expect(canOperate("superuser")).toBe(false); expect(canAdminister("superuser")).toBe(false); expect(canReview("superuser")).toBe(false); });
const manual = { user_id:"user-a",generated_key:null,brief_id:null };
test("member can edit own manual task", () => expect(canEditTask("member","user-a",manual)).toBe(true));
test("member cannot edit another user's task", () => expect(canEditTask("member","user-b",manual)).toBe(false));
test("member cannot edit a generated task", () => expect(canEditTask("member","user-a",{...manual,generated_key:"ceo:key"})).toBe(false));
test("member cannot edit a brief-linked task", () => expect(canEditTask("member","user-a",{...manual,brief_id:"brief"})).toBe(false));
test("viewer cannot edit any task", () => expect(canEditTask("viewer","user-a",manual)).toBe(false));
test("manager can edit team tasks", () => expect(canEditTask("manager","user-b",manual)).toBe(true));
test("forged non-UUID tenant identifiers fail validation", () => expect(tenantInput.safeParse({ organizationId:"other-org",businessId:null }).success).toBe(false));
test("selection hints produce different cache identities for each organisation", () => {
  const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
  setTenant({organizationId:a,businessId:null},"user-a","owner"); const before=tenantKey();
  setTenant({organizationId:b,businessId:null},"user-a","viewer"); expect(tenantKey()).not.toEqual(before);
  expect(currentTenant().organizationId).toBe(b); clearTenant(); expect(() => currentTenant()).toThrow("Select an organisation");
});