import { describe, expect, it } from "vitest";
import { cleanQuery, moveHighlight, PER_GROUP, SOURCES, toGroup } from "../src/lib/admin-search";
import { filterWithdrawals } from "../src/lib/admin-rules";

const source = (key: string) => SOURCES.find(s => s.key === key)!;

describe("admin search results", () => {
  it("links each kind of record to an existing screen", () => {
    const user = toGroup(source("users"), "ada", { total: 1, items: [{ id: "u1", firstName: "Ada", lastName: "Obi", username: "ada", email: "ada@example.com", accountType: "EARNER", status: "ACTIVE" }] });
    expect(user.items[0]).toEqual({ id: "u1", href: "/admin/users/u1", title: "Ada Obi", detail: "@ada · Earner · Active" });
    const tx = toGroup(source("transactions"), "WD", { total: 9, items: [{ id: "t1", reference: "WD/1 a", type: "WITHDRAWAL", status: "COMPLETED", amountKobo: 500000 }] });
    expect(tx.items[0].href).toBe("/admin/transactions?reference=WD%2F1%20a");
    expect(tx.allHref).toBe("/admin/transactions?reference=WD");
    expect(JSON.stringify([user, tx])).not.toContain("example.com");
    expect(JSON.stringify(tx)).not.toContain("500000");
  });
  it("shows only a few per group", () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, title: "x", platform: "X", status: "ACTIVE" }));
    expect(toGroup(source("campaigns"), "x", { total: 20, items }).items).toHaveLength(PER_GROUP);
  });
  it("refuses ticket results from an API that did not apply the search", () => {
    expect(() => toGroup(source("tickets"), "pay", { total: 1, items: [] })).toThrow();
    expect(toGroup(source("tickets"), "pay", { total: 0, items: [], q: "pay" }).items).toEqual([]);
  });
  it("trims and caps the query", () => {
    expect(cleanQuery("  a b  ")).toBe("a b");
    expect(cleanQuery("x".repeat(300))).toHaveLength(100);
  });
  it("wraps the keyboard highlight", () => {
    expect(moveHighlight(-1, 1, 3)).toBe(0); expect(moveHighlight(-1, -1, 3)).toBe(2);
    expect(moveHighlight(2, 1, 3)).toBe(0); expect(moveHighlight(0, -1, 3)).toBe(2);
    expect(moveHighlight(0, 1, 0)).toBe(-1);
  });
});

describe("filterWithdrawals", () => {
  const rows = [{ reference: "WD-1", user: { username: "ada" }, bankAccount: { accountName: "Ada Obi", bankName: "GTBank" } }, { reference: "WD-2", user: null }];
  it("returns everything for an empty search", () => { expect(filterWithdrawals(rows, " ")).toHaveLength(2); });
  it("matches username, reference, account and bank without case", () => {
    for (const q of ["@ADA", "wd-1", "obi", "gtb"]) expect(filterWithdrawals(rows, q)).toEqual([rows[0]]);
  });
});
