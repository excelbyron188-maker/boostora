import { describe, expect, it } from "vitest";
import { isAllowedFrontendOrigin, sessionCookieName, sessionCookieOptions } from "../src/lib/cookie-rules";

describe("browser session cookie policy", () => {
  it("uses the __Host- cookie in production and never sets Domain", () => {
    expect(sessionCookieName(true)).toBe("__Host-boostora_session");
    const options = sessionCookieOptions(true, true);
    expect(options).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(options).not.toHaveProperty("domain");
  });
  it("keeps local development usable without Secure", () => {
    expect(sessionCookieName(false)).toBe("boostora_session");
    expect(sessionCookieOptions(false, false)).toMatchObject({ httpOnly: true, secure: false, sameSite: "lax", path: "/" });
  });
  it("allows only the exact configured frontend origin for CORS and cookie mutations", () => {
    expect(isAllowedFrontendOrigin("https://app.example.com", "https://app.example.com")).toBe(true);
    expect(isAllowedFrontendOrigin("https://evil.example.com", "https://app.example.com")).toBe(false);
    expect(isAllowedFrontendOrigin("null", "https://app.example.com")).toBe(false);
    expect(isAllowedFrontendOrigin(undefined, "https://app.example.com")).toBe(false);
  });
});
