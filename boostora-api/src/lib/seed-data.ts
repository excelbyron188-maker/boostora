/**
 * Starter data for a fresh database (Stage 43). Pure data, no database access, so it can be unit tested.
 * Prices are integer kobo. Admins can change every rule afterwards in Admin > Settings > Pricing;
 * the seed script only ever ADDS what is missing and never overwrites an edit.
 */
import { normalizeEngagementType } from "./pure";

export type SeedPricingRule = {
  platform: "INSTAGRAM" | "FACEBOOK" | "TIKTOK" | "YOUTUBE" | "X" | "MUSIC" | "OTHER";
  engagementType: string;
  unitPriceKobo: number;
  earnerRewardKobo: number;
  minQuantity: number;
  maxQuantity: number;
};

const rule = (platform: SeedPricingRule["platform"], engagementType: string, unitPriceKobo: number, earnerRewardKobo: number, minQuantity = 10, maxQuantity = 100_000): SeedPricingRule =>
  ({ platform, engagementType: normalizeEngagementType(engagementType), unitPriceKobo, earnerRewardKobo, minQuantity, maxQuantity });

/** Every service named in the platform description, with a sensible starting margin (earner gets about 60%). */
export const SEED_PRICING_RULES: SeedPricingRule[] = [
  rule("INSTAGRAM", "LIKES", 1000, 600),
  rule("INSTAGRAM", "FOLLOWS", 2500, 1500),
  rule("INSTAGRAM", "SHARES", 1500, 900),
  rule("FACEBOOK", "LIKES", 1000, 600),
  rule("FACEBOOK", "FOLLOWS", 2500, 1500),
  rule("FACEBOOK", "COMMENTS", 3000, 1800),
  rule("FACEBOOK", "SHARES", 1500, 900),
  rule("TIKTOK", "LIKES", 1000, 600),
  rule("TIKTOK", "FOLLOWS", 2500, 1500),
  rule("TIKTOK", "SHARES", 1500, 900),
  rule("YOUTUBE", "SUBSCRIBERS", 5000, 3000),
  rule("YOUTUBE", "LIKES", 1200, 700),
  rule("YOUTUBE", "VIEWS", 800, 480, 50, 500_000),
  rule("MUSIC", "STREAMS", 800, 480, 50, 500_000),
  rule("OTHER", "SPONSORED", 2000, 1200),
];

export type SeedFaq = { question: string; answer: string; category: string; sortOrder: number };

export const SEED_FAQS: SeedFaq[] = [
  { category: "GETTING STARTED", sortOrder: 10, question: "What is Boostora?", answer: "Boostora connects people who want real social media engagement (Advertisers) with people who earn money by completing simple engagement tasks (Earners)." },
  { category: "GETTING STARTED", sortOrder: 20, question: "How do I choose between an Earner and an Advertiser account?", answer: "Choose Earner to complete tasks and get paid. Choose Advertiser to fund a wallet and run campaigns. You pick the account type when you sign up." },
  { category: "GETTING STARTED", sortOrder: 30, question: "Do I need to verify my email?", answer: "Yes. We send a verification link to your email address. You must verify it before you can sign in and use your account." },
  { category: "EARNING", sortOrder: 10, question: "How do I earn?", answer: "Open an available task, follow the instructions on the social media link, come back to Boostora and submit your proof. When your submission is approved, the reward is added to your wallet." },
  { category: "EARNING", sortOrder: 20, question: "Why was my task rejected?", answer: "Rejected tasks show a reason. Common reasons are a missing or unclear screenshot, a wrong username, or an action that was not completed. Tasks that are rejected do not earn rewards." },
  { category: "EARNING", sortOrder: 30, question: "How do I withdraw my earnings?", answer: "Add a bank account, then request a withdrawal from your wallet once you reach the minimum withdrawal amount. Requests are reviewed before payout." },
  { category: "ADVERTISING", sortOrder: 10, question: "How do I start a campaign?", answer: "Fund your advertiser wallet, choose a platform and engagement type, enter the post or account link and the quantity you want, then submit the campaign for approval." },
  { category: "ADVERTISING", sortOrder: 20, question: "Can I pause or cancel a campaign?", answer: "Yes. You can pause and resume a campaign at any time, and cancel or stop eligible campaigns. Unspent funds can be refunded to your wallet where supported." },
  { category: "REFERRALS", sortOrder: 10, question: "How do referrals work?", answer: "Share your referral link or code. When someone you refer joins and is active, you earn a commission as set by the platform." },
  { category: "SECURITY", sortOrder: 10, question: "How is my account protected?", answer: "Passwords are stored securely, sign-in is protected against repeated guessing, bank details are encrypted, and suspicious activity can lead to an account being restricted or suspended." },
];
