import { describe, expect, it } from "vitest";
import { parseTrustProxyHops, resolveClientIpFromForwarded } from "../src/lib/proxy-rules";

describe("trusted proxy configuration", () => {
  it("defaults to one hop and accepts only integers from zero through three", () => {
    expect(parseTrustProxyHops(undefined)).toBe(1);
    expect(parseTrustProxyHops("1")).toBe(1);
    expect(parseTrustProxyHops("0")).toBe(0);
    expect(parseTrustProxyHops("2")).toBe(2);
    expect(parseTrustProxyHops("3")).toBe(3);
    for (const value of ["-1", "4", "1.5", "abc"]) expect(() => parseTrustProxyHops(value)).toThrow();
  });
  it("does not trust forwarded headers when zero proxy hops are configured", () => {
    expect(resolveClientIpFromForwarded("203.0.113.10", "198.51.100.1", 0)).toBe("203.0.113.10");
  });
  it("selects the client behind Render and Cloudflare using the configured hop count", () => {
    const xff = "198.51.100.44, 192.0.2.20";
    expect(resolveClientIpFromForwarded("203.0.113.10", xff, 1)).toBe("192.0.2.20");
    expect(resolveClientIpFromForwarded("203.0.113.10", xff, 2)).toBe("198.51.100.44");
  });
  it("does not let a client-supplied X-Forwarded-For override the socket when no proxy is trusted", () => {
    expect(resolveClientIpFromForwarded("203.0.113.10", "1.1.1.1, 2.2.2.2", 0)).toBe("203.0.113.10");
  });
});

describe("Express numeric trust-proxy behaviour", () => {
  it("ignores spoofed X-Forwarded-For when no proxy hop is trusted", async () => {
    const express = (await import("express")).default;
    const app = express(); app.set("trust proxy", 0); app.get("/ip", (req, res) => res.json({ ip: req.ip }));
    const server = app.listen(0);
    try {
      const address = server.address(); if (!address || typeof address === "string") throw new Error("Test server did not bind a TCP port.");
      const response = await fetch(`http://127.0.0.1:${address.port}/ip`, { headers: { "X-Forwarded-For": "1.1.1.1, 2.2.2.2", Connection: "close" } });
      const body = await response.json() as { ip: string };
      expect(body.ip).toContain("127.0.0.1");
    } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
  });
  it("selects the expected address with one or two trusted proxy hops", async () => {
    const express = (await import("express")).default;
    for (const [hops, expected] of [[1, "192.0.2.20"], [2, "198.51.100.44"]] as const) {
      const app = express(); app.set("trust proxy", hops); app.get("/ip", (req, res) => res.json({ ip: req.ip }));
      const server = app.listen(0);
      try {
        const address = server.address(); if (!address || typeof address === "string") throw new Error("Test server did not bind a TCP port.");
        const response = await fetch(`http://127.0.0.1:${address.port}/ip`, { headers: { "X-Forwarded-For": "198.51.100.44, 192.0.2.20", Connection: "close" } });
        const body = await response.json() as { ip: string };
        expect(body.ip).toBe(expected);
      } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
    }
  });
});
