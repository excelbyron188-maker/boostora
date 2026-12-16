import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contactHref, FOOTER_GROUPS, NAV_LINKS, PUBLIC_PATHS } from "../src/lib/site";
import { groupFaqs, validateContact, categoryLabel } from "../src/lib/public-api";

describe("public site links", () => {
  const pageFor = (path: string) => join(__dirname, "../src/app/(public)", path === "/" ? "" : path, "page.tsx");
  it("every public path has a page", () => { for (const p of PUBLIC_PATHS) expect(existsSync(pageFor(p)), p).toBe(true); });
  it("header and footer only link to public pages", () => {
    const hrefs = [...NAV_LINKS.map(l => l.href), ...FOOTER_GROUPS.flatMap(g => g.links.map(l => l.href))];
    for (const h of hrefs) expect(PUBLIC_PATHS as readonly string[]).toContain(h);
  });
});

describe("contactHref", () => {
  it("builds links and rejects junk", () => {
    expect(contactHref("email", "help@boostora.com")).toBe("mailto:help@boostora.com");
    expect(contactHref("email", "not an email")).toBeNull();
    expect(contactHref("whatsapp", "+234 801 234 5678")).toBe("https://wa.me/2348012345678");
    expect(contactHref("whatsapp", "12")).toBeNull();
    expect(contactHref("telegram", "@boostora_help")).toBe("https://t.me/boostora_help");
    expect(contactHref("telegram", "javascript:alert(1)")).toBeNull();
    expect(contactHref("telegram", "http://evil.test")).toBeNull();
    expect(contactHref("email", "")).toBeNull();
  });
});

describe("validateContact", () => {
  it("accepts a good message", () => expect(validateContact({ name: "Ada", email: "ada@example.com", message: "I need help with a task." })).toEqual({}));
  it("flags each bad field", () => {
    const e = validateContact({ name: "A", email: "nope", message: "short" });
    expect(Object.keys(e).sort()).toEqual(["email", "message", "name"]);
    expect(validateContact({ name: "Ada", email: "ada@example.com", message: "x".repeat(3001) }).message).toBeTruthy();
  });
});

describe("faq helpers", () => {
  it("groups by category in order", () => {
    const g = groupFaqs([{ id: "1", question: "a", answer: "a", category: "B" }, { id: "2", question: "b", answer: "b", category: "A" }, { id: "3", question: "c", answer: "c", category: "B" }]);
    expect(g.map(x => x.category)).toEqual(["B", "A"]);
    expect(g[0].faqs).toHaveLength(2);
  });
  it("labels categories", () => expect(categoryLabel("ACCOUNT_SECURITY")).toBe("Account security"));
});
