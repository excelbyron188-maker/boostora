import { describe, expect, it } from "vitest";
import { homeFor, safeNext } from "../src/lib/auth-paths";
import { passwordChecks, validateEmail, validatePassword, validateUsername } from "../src/lib/validation";

describe("safeNext", () => {
  it("falls back to the role home", () => {
    expect(safeNext(null, "EARNER")).toBe("/earner");
    expect(safeNext("", "ADVERTISER")).toBe("/advertiser");
    expect(safeNext("/admin/users", "EARNER")).toBe("/earner");
  });
  it("keeps paths inside the person's own area", () => {
    expect(safeNext("/earner/tasks", "EARNER")).toBe("/earner/tasks");
    expect(safeNext("/admin", "ADMIN")).toBe("/admin");
    expect(safeNext("/earnerx", "EARNER")).toBe("/earner");
  });
  it("refuses other sites and tricks", () => {
    for (const bad of ["//evil.com", "https://evil.com", "/earner/../x://y", "/earner\\..\\evil", "javascript:alert(1)"]) expect(safeNext(bad, "EARNER")).toBe("/earner");
  });
  it("homeFor", () => { expect(homeFor("ADMIN")).toBe("/admin"); });
});
describe("validation", () => {
  it("password", () => { expect(validatePassword("abcd1234")).toBeNull(); expect(validatePassword("abcdefgh")).not.toBeNull(); expect(passwordChecks("a1").filter(c => !c.ok).length).toBe(1); });
  it("username/email", () => { expect(validateUsername("ada_o")).toBeNull(); expect(validateUsername("a")).not.toBeNull(); expect(validateEmail("a@b.co")).toBeNull(); expect(validateEmail("a@b")).not.toBeNull(); });
});
