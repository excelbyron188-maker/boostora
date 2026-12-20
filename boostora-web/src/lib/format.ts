/** Display labels and date formatting shared by the Earner screens. */
const PLATFORMS: Record<string, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
  YOUTUBE: "YouTube",
  X: "X",
  SNAPCHAT: "Snapchat",
  TELEGRAM: "Telegram",
  THREADS: "Threads",
  WHATSAPP: "WhatsApp",
  LINKEDIN: "LinkedIn",
  PINTEREST: "Pinterest",
  REDDIT: "Reddit",
  TWITCH: "Twitch",
  DISCORD: "Discord",
  WECHAT: "WeChat",
  MUSIC: "Music",
  OTHER: "Other",
};
export const PLATFORM_KEYS = Object.keys(PLATFORMS);
export const platformLabel = (p: string) => PLATFORMS[p] ?? p;

export const humanize = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^\w/, c => c.toUpperCase());

const TX_LABELS: Record<string, string> = { TASK_REWARD: "Task reward", REFERRAL_REWARD: "Referral commission", DEPOSIT: "Deposit", CAMPAIGN_DEBIT: "Campaign payment", WITHDRAWAL: "Withdrawal", REFUND: "Refund", ADJUSTMENT: "Adjustment" };
export const txLabel = (t: string) => TX_LABELS[t] ?? humanize(t);
/** Money coming in to the wallet. Withdrawals and campaign payments leave it. */
export const isCredit = (type: string, amountKobo: number) => type === "WITHDRAWAL" || type === "CAMPAIGN_DEBIT" ? false : type === "ADJUSTMENT" ? amountKobo >= 0 : true;

const dateFmt = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const valid = (iso: string | null | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso) : null);
export const formatDate = (iso: string | null | undefined) => { const d = valid(iso); return d ? dateFmt.format(d) : "—"; };
export const formatDateTime = (iso: string | null | undefined) => { const d = valid(iso); return d ? dateTimeFmt.format(d) : "—"; };
