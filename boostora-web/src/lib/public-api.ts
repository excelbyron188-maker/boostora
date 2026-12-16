import { api } from "./api";

export type PublicFaq = { id: string; question: string; answer: string; category: string };
export type PublicContact = { email?: string; whatsapp?: string; telegram?: string; hours?: string };

/** Public endpoints: no sign-in token is sent. */
export const publicApi = {
  faqs: (signal?: AbortSignal) => api<{ items: PublicFaq[] }>("/api/support/faqs", { auth: false, signal }),
  contact: (signal?: AbortSignal) => api<PublicContact>("/api/support/contact", { auth: false, signal }),
  sendContact: (body: { name: string; email: string; message: string; captchaToken?: string }) => api<null>("/api/support/contact-requests", { method: "POST", body, auth: false }),
};

/** Validation for the contact form. Mirrors the API's limits; the API still checks everything again. */
export function validateContact(f: { name: string; email: string; message: string }) {
  const e: Partial<Record<"name" | "email" | "message", string>> = {};
  const name = f.name.trim(), email = f.email.trim(), message = f.message.trim();
  if (name.length < 2) e.name = "Enter your name.";
  else if (name.length > 100) e.name = "Name is too long.";
  if (!email) e.email = "Enter your email address.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) e.email = "Enter a valid email address.";
  if (message.length < 10) e.message = "Write at least 10 characters.";
  else if (message.length > 3000) e.message = "Message is too long (3,000 characters at most).";
  return e;
}

/** Group FAQs by category, keeping the order the API returned. */
export function groupFaqs(items: PublicFaq[]) {
  const map = new Map<string, PublicFaq[]>();
  for (const f of items) { const k = f.category || "GENERAL"; map.set(k, [...(map.get(k) ?? []), f]); }
  return [...map.entries()].map(([category, faqs]) => ({ category, faqs }));
}

export const categoryLabel = (c: string) => c.toLowerCase().replace(/_/g, " ").replace(/^\w/, m => m.toUpperCase());

/** Shown only when the admin has not published any FAQs yet. Keep these free of figures that the admin can change. */
export const STARTER_FAQS: PublicFaq[] = [
  { id: "s1", category: "GENERAL", question: "What is Boostora?", answer: "Boostora connects people who want to earn by completing simple social media tasks with advertisers who want real engagement on their accounts and posts." },
  { id: "s2", category: "EARNING", question: "How do I get paid for a task?", answer: "Open a task, follow the instructions on your own account, then send your proof. Once the proof is reviewed and approved, the reward is added to your wallet." },
  { id: "s3", category: "EARNING", question: "Why was my task rejected?", answer: "Every rejection comes with a reason, shown in your task history. Common reasons are unclear proof, a task that was not completed, or the same proof sent twice." },
  { id: "s4", category: "EARNING", question: "How do withdrawals work?", answer: "Add a bank account, request a withdrawal from your wallet, and our team reviews it. There is a minimum amount, which you can see in your wallet. Withdrawals are not instant." },
  { id: "s5", category: "ADVERTISING", question: "How do I start a campaign?", answer: "Fund your advertiser wallet, choose a platform and type of engagement, enter your link and quantity, and submit. A campaign goes live after it is reviewed and approved." },
  { id: "s6", category: "ADVERTISING", question: "Can I pause or cancel a campaign?", answer: "Yes. You can pause and resume a campaign, and cancel it while it is eligible. Unused budget handling and refund eligibility are shown on the campaign page." },
  { id: "s7", category: "ACCOUNT", question: "Do I need to verify my email?", answer: "Yes. Verifying your email keeps your account and your money safe, and you need it to use your account." },
];
