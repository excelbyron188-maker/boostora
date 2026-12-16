import { describe, expect, it } from "vitest";
import { getRegistrableDomain, isManagedPlatformHost } from "../src/lib/site-domain";

describe("public-suffix-aware registrable domains", () => {
  it("uses multi-label public suffixes", () => {
    expect(getRegistrableDomain("app.example.co.uk")).toBe("example.co.uk");
    expect(getRegistrableDomain("api.example.com.au")).toBe("example.com.au");
  });
  it("honours private suffixes", () => {
    expect(getRegistrableDomain("tenant.github.io")).toBe("tenant.github.io");
    expect(getRegistrableDomain("one.github.io")).not.toBe(getRegistrableDomain("two.github.io"));
  });
  it("rejects IPs, localhost and bare public suffixes", () => {
    expect(getRegistrableDomain("127.0.0.1")).toBeNull();
    expect(getRegistrableDomain("localhost")).toBeNull();
    expect(getRegistrableDomain("co.uk")).toBeNull();
  });
  it("identifies hosted-platform subdomains that require custom domains", () => {
    for (const host of ["boostora.onrender.com", "boostora.vercel.app", "boostora.netlify.app", "boostora.herokuapp.com", "boostora.pages.dev"]) expect(isManagedPlatformHost(host)).toBe(true);
    expect(isManagedPlatformHost("app.boostora.example")).toBe(false);
  });
});
