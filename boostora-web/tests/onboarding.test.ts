import { describe, expect, it } from "vitest";
import { EMPTY_STATE, parseState, stepDone } from "../src/lib/onboarding";

describe("parseState", () => {
  it("returns the empty state for missing or broken storage", () => {
    expect(parseState(null)).toEqual(EMPTY_STATE);
    expect(parseState("not json")).toEqual(EMPTY_STATE);
    expect(parseState("42")).toEqual(EMPTY_STATE);
  });
  it("keeps only valid values", () => {
    expect(parseState(JSON.stringify({ dismissed: true, tourDone: "yes", seen: ["a", 3, "b"] }))).toEqual({ dismissed: true, tourDone: false, seen: ["a", "b"] });
  });
});

describe("stepDone", () => {
  const base = { id: "x", title: "t", hint: "h", href: "/x" };
  it("uses real completion when given", () => {
    expect(stepDone({ ...base, done: true }, [])).toBe(true);
    expect(stepDone({ ...base, done: false }, ["x"])).toBe(false);
  });
  it("is unknown while data is missing", () => expect(stepDone(base, ["x"])).toBeUndefined());
  it("visit-only steps are done once opened", () => {
    expect(stepDone({ ...base, markOnVisit: true }, [])).toBe(false);
    expect(stepDone({ ...base, markOnVisit: true }, ["x"])).toBe(true);
  });
});
