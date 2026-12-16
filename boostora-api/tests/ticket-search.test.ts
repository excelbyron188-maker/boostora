import { describe, expect, it } from "vitest";
import { ticketListFilter } from "../src/lib/ticket-search";

const where = (query: unknown) => { const f = ticketListFilter(query); if (!f.ok) throw new Error("rejected"); return f.where; };

describe("ticketListFilter", () => {
  it("keeps the old behaviour without a search: one status, OPEN by default", () => {
    expect(where({})).toEqual({ status: "OPEN" });
    expect(where({ status: "CLOSED", page: "2" })).toEqual({ status: "CLOSED" });
  });
  it("searches subject and username across every status", () => {
    const w = where({ q: "  payout " });
    expect(w.status).toBeUndefined();
    expect(w.OR).toEqual([{ subject: { contains: "payout", mode: "insensitive" } }, { user: { username: { contains: "payout", mode: "insensitive" } } }]);
  });
  it("combines a search with a status", () => {
    expect(where({ q: "ada", status: "RESOLVED" }).status).toBe("RESOLVED");
  });
  it("ignores a search shorter than two characters", () => {
    expect(where({ q: "a" })).toEqual({ status: "OPEN" });
  });
  it("rejects unknown statuses, repeated parameters and very long text", () => {
    for (const bad of [{ status: "NOPE" }, { q: ["a", "b"] }, { q: "x".repeat(101) }]) expect(ticketListFilter(bad).ok).toBe(false);
  });
});
