/**
 * DESIGN PREVIEW ONLY. Made-up values used by the Stage 16 sample screens so the layouts can be judged.
 * Nothing here comes from the API. Each screen that imports this file shows a "Sample data" badge,
 * and the import is removed when that screen is connected to the backend (Stages 18-20, 22).
 */
export const SAMPLE_EARNER = {
  name: "Ada", balanceKobo: 1_245_000, pendingKobo: 180_000, totalEarnedKobo: 4_860_000,
  tasks: [
    { id: "s1", title: "Follow @brightcafe on Instagram", platform: "Instagram", rewardKobo: 5_000, spotsLeft: 120 },
    { id: "s2", title: "Like this YouTube video", platform: "YouTube", rewardKobo: 3_500, spotsLeft: 48 },
    { id: "s3", title: "Share the launch post on Facebook", platform: "Facebook", rewardKobo: 8_000, spotsLeft: 15 },
  ],
};

export const SAMPLE_ADVERTISER = {
  balanceKobo: 8_500_000, reservedKobo: 2_000_000, spentKobo: 3_450_000,
  campaigns: [
    { id: "c1", name: "Brand launch followers", platform: "Instagram", status: "ACTIVE", done: 640, total: 1000 },
    { id: "c2", name: "Product video likes", platform: "YouTube", status: "PENDING_APPROVAL", done: 0, total: 500 },
    { id: "c3", name: "Page growth", platform: "Facebook", status: "PAUSED", done: 210, total: 800 },
  ],
};

export const SAMPLE_ADMIN = {
  stats: [
    { label: "Users", value: "1,284", hint: "+37 this week" }, { label: "Pending submissions", value: "86", hint: "Oldest 3h" },
    { label: "Campaigns to review", value: "9", hint: "2 over 24h" }, { label: "Pending withdrawals", value: "14", hint: "₦412,000.00 total" },
  ],
  withdrawals: [
    { id: "w1", user: "ada_o", amountKobo: 1_500_000, status: "PENDING", date: "12 Dec" },
    { id: "w2", user: "tunde22", amountKobo: 700_000, status: "APPROVED", date: "12 Dec" },
    { id: "w3", user: "chioma_k", amountKobo: 2_250_000, status: "PROCESSING", date: "11 Dec" },
    { id: "w4", user: "femi.b", amountKobo: 500_000, status: "FAILED", date: "11 Dec" },
  ],
};
