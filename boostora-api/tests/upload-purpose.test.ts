import { describe, expect, it } from "vitest";
import { uploadPurposeMatches } from "../src/lib/storage-rules";

describe("uploaded file purpose isolation", () => {
  it("allows task proof only in the proof workflow", () => {
    expect(uploadPurposeMatches("PROOF", "PROOF")).toBe(true);
    expect(uploadPurposeMatches("SUPPORT", "PROOF")).toBe(false);
  });
  it("allows support evidence only in the support workflow", () => {
    expect(uploadPurposeMatches("SUPPORT", "SUPPORT")).toBe(true);
    expect(uploadPurposeMatches("PROOF", "SUPPORT")).toBe(false);
  });
  it("rejects legacy unclassified files until they are uploaded again", () => {
    expect(uploadPurposeMatches(null, "PROOF")).toBe(false);
    expect(uploadPurposeMatches(undefined, "SUPPORT")).toBe(false);
  });
});
