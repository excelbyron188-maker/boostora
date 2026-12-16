/** Public-website constants. Change copy, links and legal switches here, not inside the pages. */
export const SITE_NAME = "Boostora";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const SITE_DESCRIPTION = "Earn from simple social tasks, or grow your reach with real engagement.";

/**
 * The Terms, Privacy and Cookie pages are working drafts written for this product.
 * While this is true, they show a notice that they are awaiting legal review.
 * Set NEXT_PUBLIC_LEGAL_REVIEWED=yes once a lawyer has approved the final wording.
 */
export const LEGAL_DRAFT = process.env.NEXT_PUBLIC_LEGAL_REVIEWED !== "yes";
export const LEGAL_UPDATED = "December 2026";

export const NAV_LINKS = [
  { label: "How it works", href: "/how-it-works" },
  { label: "Earn", href: "/earners" },
  { label: "Advertise", href: "/advertisers" },
  { label: "FAQ", href: "/faq" },
  { label: "Contact", href: "/contact" },
] as const;

export const FOOTER_GROUPS = [
  { title: "Product", links: [{ label: "How it works", href: "/how-it-works" }, { label: "For earners", href: "/earners" }, { label: "For advertisers", href: "/advertisers" }, { label: "Security", href: "/security" }] },
  { title: "Support", links: [{ label: "FAQ", href: "/faq" }, { label: "Contact us", href: "/contact" }] },
  { title: "Legal", links: [{ label: "Terms and conditions", href: "/terms" }, { label: "Privacy policy", href: "/privacy" }, { label: "Cookie policy", href: "/cookies" }] },
] as const;

/** Every public path, used by the sitemap. */
export const PUBLIC_PATHS = ["/", "/how-it-works", "/earners", "/advertisers", "/faq", "/contact", "/security", "/terms", "/privacy", "/cookies"] as const;

/** Turn the support values from the API into links. Accepts a phone number/handle/URL and returns null when unusable. */
export function contactHref(kind: "email" | "whatsapp" | "telegram", raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (kind === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : null;
  if (/^https:\/\//i.test(v)) return v;
  if (kind === "whatsapp") { const d = v.replace(/[^\d]/g, ""); return d.length >= 7 ? `https://wa.me/${d}` : null; }
  const h = v.replace(/^@/, "");
  return /^[A-Za-z0-9_]{4,}$/.test(h) ? `https://t.me/${h}` : null;
}
