import { describe, expect, it, vi } from "vitest";
vi.mock("../src/lib/prisma", () => ({ prisma: { $queryRaw: vi.fn() } }));
import { prisma } from "../src/lib/prisma";
import { createLimiter, inMemoryGlobalRateLimit } from "../src/lib/rate-limit";

describe("bounded in-memory request limiter", () => {
  it("limits each key independently and resets after the window", () => {
    let now = 0;
    const limiter = createLimiter(2, 1000, () => now, 10);
    expect(limiter.hit("ip-a").allowed).toBe(true);
    expect(limiter.hit("ip-a").allowed).toBe(true);
    expect(limiter.hit("ip-a").allowed).toBe(false);
    expect(limiter.hit("ip-b").allowed).toBe(true);
    now = 1001;
    limiter.sweep();
    // Both buckets have expired; each key is independently admitted into a fresh window.
    expect(limiter.hit("ip-b").allowed).toBe(true);
    expect(limiter.hit("ip-a").allowed).toBe(true);
    expect(limiter.size()).toBe(2);
  });
  it("caps memory when many distinct IP keys arrive", () => {
    const limiter = createLimiter(10, 60_000, () => 0, 3);
    for (const key of ["a", "b", "c", "d", "e"]) limiter.hit(key);
    expect(limiter.size()).toBe(3);
    expect(limiter.hit("a").allowed).toBe(true);
    // Capacity pressure evicts the oldest bucket rather than blocking every new client.
    expect(limiter.hit("new-client").allowed).toBe(true);
    expect(limiter.size()).toBe(3);
  });
  it("sweeps expired keys", () => {
    let now = 0;
    const limiter = createLimiter(2, 10, () => now, 10);
    limiter.hit("a"); limiter.hit("b");
    now = 11; limiter.sweep();
    expect(limiter.size()).toBe(0);
  });
});

describe("global middleware avoids per-request database writes", () => {
  it("passes an ordinary request through the in-memory limiter without a SQL write", () => {
    const middleware = inMemoryGlobalRateLimit();
    const req = { ip: "198.51.100.99" } as any;
    const res = { setHeader: vi.fn() } as any;
    const next = vi.fn();
    middleware(req, res, next);
    expect(next).toHaveBeenCalledOnce();
    expect((prisma as any).$queryRaw).not.toHaveBeenCalled();
  });
});
